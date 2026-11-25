-- 0011_cleanup_expired — limpeza diária de dados vencidos (ADR 0023).
--
-- * Índice novo em `verifications.expires_at` (a única coluna filtrada pela limpeza que ainda
--   não tinha índice; as demais já têm — `sessions_expires_at_idx`, `oauth_*_expires_at_idx`,
--   `rate_limits_last_request_idx`).
-- * `app.cleanup_expired()`: SECURITY DEFINER (dono = migrador, como `app.leave_household()`
--   da 0004), `search_path` fixo, EXECUTE só para `financas_app`. Sem parâmetros: não recebe
--   nada do cliente e apaga **só** o que venceu. Devolve as contagens por tabela (jsonb).
--   Nenhuma tabela financeira (com RLS) é tocada.
--
-- Regras (detalhes e o porquê na ADR 0023):
--   sessions               expires_at < now() - 1 h (folga > vida do access token OAuth, 15 min)
--   oauth_access_tokens    vencidos, exceto o mais recente de cada (usuário, cliente) — ele é o
--                          "último uso" mostrado em Conexões do Claude
--   oauth_refresh_tokens   vencidos, fora da janela de replay da rotação e sem access token
--                          retido apontando para eles. Revogados ainda válidos FICAM (o plugin
--                          usa o revogado reapresentado para invalidar a família — roubo)
--   oauth_client_assertions / verifications   expires_at < now()
--   rate_limits            last_request (epoch ms) há mais de 1 dia (maior janela: 1 h)
--   oauth_clients          só os de registro dinâmico (DCR: client_discovery_id null, sem dono),
--                          criados há > 30 dias, sem consentimento e sem token não vencido.
--                          CIMD (client_discovery_id = 'cimd') nunca.
CREATE INDEX "verifications_expires_at_idx" ON "verifications" USING btree ("expires_at");--> statement-breakpoint
CREATE FUNCTION app.cleanup_expired() RETURNS jsonb
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
  DECLARE
    v_now timestamptz := now();
    v_now_ms bigint := (extract(epoch FROM now()) * 1000)::bigint;
    v_sessions bigint;
    v_access bigint;
    v_refresh bigint;
    v_assertions bigint;
    v_verifications bigint;
    v_rate_limits bigint;
    v_clients bigint;
  BEGIN
    -- Uma execução por vez (agendamento + `pnpm db:cleanup` ao mesmo tempo): a segunda espera e
    -- encontra pouco ou nada para apagar.
    PERFORM pg_advisory_xact_lock(7243917011);

    DELETE FROM public.sessions WHERE expires_at < v_now - interval '1 hour';
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    DELETE FROM public.oauth_access_tokens t
     WHERE t.expires_at < v_now
       AND EXISTS (
         SELECT 1 FROM public.oauth_access_tokens n
          WHERE n.client_id = t.client_id
            AND n.user_id IS NOT DISTINCT FROM t.user_id
            AND (n.created_at, n.id) > (t.created_at, t.id)
       );
    GET DIAGNOSTICS v_access = ROW_COUNT;

    DELETE FROM public.oauth_refresh_tokens r
     WHERE r.expires_at < v_now
       AND (r.rotation_replay_expires_at IS NULL OR r.rotation_replay_expires_at < v_now)
       AND NOT EXISTS (SELECT 1 FROM public.oauth_access_tokens a WHERE a.refresh_id = r.id);
    GET DIAGNOSTICS v_refresh = ROW_COUNT;

    DELETE FROM public.oauth_client_assertions WHERE expires_at < v_now;
    GET DIAGNOSTICS v_assertions = ROW_COUNT;

    DELETE FROM public.verifications WHERE expires_at < v_now;
    GET DIAGNOSTICS v_verifications = ROW_COUNT;

    DELETE FROM public.rate_limits WHERE last_request < v_now_ms - 86400000;
    GET DIAGNOSTICS v_rate_limits = ROW_COUNT;

    -- FKs para oauth_clients(client_id) são ON DELETE CASCADE (client_resources, tokens retidos
    -- já vencidos); consentimentos nunca são apagados aqui (cliente com consentimento fica).
    DELETE FROM public.oauth_clients c
     WHERE c.client_discovery_id IS NULL
       AND c.user_id IS NULL
       AND c.reference_id IS NULL
       AND c.created_at < v_now - interval '30 days'
       AND NOT EXISTS (SELECT 1 FROM public.oauth_consents k WHERE k.client_id = c.client_id)
       AND NOT EXISTS (
         SELECT 1 FROM public.oauth_access_tokens a
          WHERE a.client_id = c.client_id AND a.expires_at >= v_now
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.oauth_refresh_tokens r
          WHERE r.client_id = c.client_id AND r.expires_at >= v_now
       );
    GET DIAGNOSTICS v_clients = ROW_COUNT;

    RETURN jsonb_build_object(
      'sessions', v_sessions,
      'oauth_access_tokens', v_access,
      'oauth_refresh_tokens', v_refresh,
      'oauth_client_assertions', v_assertions,
      'verifications', v_verifications,
      'rate_limits', v_rate_limits,
      'oauth_clients', v_clients
    );
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cleanup_expired() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cleanup_expired() TO financas_app;
