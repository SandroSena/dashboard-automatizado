-- down de 0014_starting_balances.
--
-- Perda de dados documentada: os pontos de partida somem (o status volta a começar em zero no
-- primeiro lançamento pessoal); nenhum lançamento é tocado. A política e o RLS saem com a tabela.
DROP TABLE "starting_balances";
