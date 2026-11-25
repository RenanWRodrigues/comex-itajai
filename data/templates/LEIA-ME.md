# Modelos de importação (CSV)
Separador `;`, decimal com vírgula, datas `dd/MM/yyyy HH:mm` (horário de Brasília). Dados **fictícios** de exemplo.
- `embarques.csv` — um embarque por linha (base de OTD, OTIF, pontualidade, trânsito, rolagem).
- `conteineres.csv` — contêineres com descarga, saída, devolução do vazio, free time e tarifas
  (`tariff_tiers`: faixas `de-até:valor_por_dia`, `6+` = do 6º dia em diante).
- `eventos.csv` — eventos de marco (atracação, registro da declaração, canal, liberação…).
- `faturas.csv` — faturas de demurrage/detention dos armadores.
