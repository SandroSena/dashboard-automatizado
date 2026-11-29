/* eslint-disable -- script de impressão do manual, fora do build (como docs/design/opcoes/tools) */
// Comportamento comum dos documentos do manual (roda no Edge antes de imprimir).
//
// 1. Capturas: <div class="shot" data-cap="nome.png" [data-fallback="caminho"] data-src="app|usuario">
//    tenta ../capturas/nome.png; se não existir, o data-fallback (caminho alternativo; hoje
//    nenhum HTML usa); se nada existir, vira placeholder "Captura pendente" com o nome do
//    arquivo. Trocar uma figura = pôr o arquivo em docs/manual/capturas/ e gerar de novo.
//    Destaques (.mark, .hl, .arrows, .redact) só aparecem quando há imagem.
// 2. Sumário: preenche .pg[data-for] com window.PAGINAS (arquivo <doc>.paginas.js, gerado
//    pelo tools/build.ps1 a partir do PDF).
// 3. Pré-visualização: #id na URL mostra só aquela seção.
// Ao terminar, <html data-caps="done"> (o check.mjs espera por isso).
(() => {
  const CAP_DIR = '../capturas/';
  const shots = [...document.querySelectorAll('.shot[data-cap]')];
  let left = shots.length;
  const done = () => {
    left -= 1;
    if (left <= 0) document.documentElement.dataset.caps = 'done';
  };
  if (!left) document.documentElement.dataset.caps = 'done';

  const pending = (shot) => {
    shot.classList.add('pending');
    if (shot.dataset.ratio) shot.style.setProperty('--ratio', shot.dataset.ratio);
    const box = document.createElement('div');
    box.className = 'pending-label';
    const who = shot.dataset.src === 'usuario' ? 'Captura pelo usuário' : 'Captura do app';
    box.innerHTML = '<b>Captura pendente</b><code></code><span></span>';
    box.querySelector('code').textContent = `capturas/${shot.dataset.cap}`;
    box.querySelector('span').textContent = who;
    shot.append(box);
  };

  for (const shot of shots) {
    const tries = [CAP_DIR + shot.dataset.cap];
    if (shot.dataset.fallback) tries.push(shot.dataset.fallback);
    const img = document.createElement('img');
    img.alt = shot.dataset.alt ?? '';
    // Recorte: data-img-style="width:211.8%;margin-left:-111.8%" (margens em % da largura).
    if (shot.dataset.imgStyle) img.style.cssText = shot.dataset.imgStyle;
    let i = 0;
    // Ilustração embutida (.illo): vale só enquanto não houver captura de verdade.
    const illo = shot.querySelector('.illo');
    img.addEventListener('load', () => {
      if (illo) {
        illo.remove();
        shot.classList.remove('illustration');
        shot.closest('figure')?.querySelector('.illo-tag')?.remove();
      }
      done();
    });
    img.addEventListener('error', () => {
      i += 1;
      if (i < tries.length) {
        img.src = tries[i];
      } else {
        img.remove();
        if (illo) shot.classList.add('illustrated');
        else pending(shot);
        done();
      }
    });
    shot.prepend(img);
    img.src = tries[0];
  }

  const pages = window.PAGINAS ?? {};
  document.querySelectorAll('.pg[data-for]').forEach((el) => {
    const n = pages[el.dataset.for];
    if (n) el.textContent = String(n);
  });

  const h = location.hash.slice(1);
  if (h && document.getElementById(h)) {
    document.querySelectorAll('.sheet').forEach((s) => {
      if (s.id !== h) s.style.display = 'none';
    });
  }
})();
