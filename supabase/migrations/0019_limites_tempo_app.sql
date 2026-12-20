-- Rede de segurança: nenhuma consulta ou transação parada da app prende uma ligação durante minutos.
-- (Em 2026-12-20 ficaram ligações penduradas em ClientRead e páginas a dar timeout aos 300 s.)
alter role h2p360_app set statement_timeout = '60s';
alter role h2p360_app set idle_in_transaction_session_timeout = '60s';
alter role h2p360_app set lock_timeout = '15s';
