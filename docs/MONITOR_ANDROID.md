# Monitor Android (somente leitura)

## Ativação

Configure `MONITOR_TOKEN_SHA256` no ambiente do backend: SHA-256 hexadecimal
de um token aleatório exclusivo de 32 bytes, representado por 64 caracteres hexadecimais.
O token original fica somente no aparelho (`~/servidor/monitor/integracoes.env`).
Não coloque token ou hash real em arquivos versionados. Hash ausente ou inválido
retorna 503 somente nestas rotas; não impede pedidos/login do sistema.
Remova a variável para desativar. Rotação exige atualizar o hash e a chave do aparelho.

## Contrato v1

Todas as chamadas exigem HTTPS e `Authorization: Bearer <token>`.
Cookies administrativos e tokens na URL não autorizam acesso.
As respostas usam `{status: "success", data: ...}`, `Cache-Control: no-store`,
limite de 120 requisições/minuto/IP e timeout de consulta de 5 segundos.
Não há escritas, migrations ou dependências novas.

- `GET /monitor/catalogo?after=0&limit=100`: `items`, `next_after`.
  Paginação por ID (string, sem perda de precisão); máximo 200 registros/página.
  Inclui itens indisponíveis/inativos; exclui itens removidos logicamente.
- `GET /monitor/logins?date=2026-12-02`: `date`, `timezone`, `as_of`,
  `successful_logins`, `last_login_at`. Sem `date`, usa hoje em Brasília.
  Dia civil em `America/Sao_Paulo`; início inclusivo, próximo dia exclusivo,
  limitado ao instante da consulta. Conta somente o evento exato de login
  bem-sucedido. Não retorna nomes, e-mails, IPs, payloads ou tentativas recusadas.

O resumo das 22h representa 00h até o instante da consulta, não inclui eventos
posteriores às 22h. Login mede autenticações, não visitas nem uso de sessão já aberta.
Falha de consulta deve aparecer como indisponível, nunca como zero logins.

## Fotos da Marmitaria

O catálogo retorna alimentos com `image_path`, calculado conforme o frontend:
`/alimentos/${encodeURIComponent(nome.trim())}.webp`.
O cliente deve conferir esse caminho no frontend confiável, sem normalizar acentos
ou maiúsculas. HTTP 404 significa foto ausente; timeout/5xx significa leitura
indisponível. `padrao.webp` é fallback, não uma foto específica.
Produtos extras e marmitas especiais não possuem campo de foto neste backend;
não devem ser marcados automaticamente como pendentes.

## Testes

`npm run test:monitor` valida autorização, paginação, datas, privacidade e SQL
sem acesso ao banco real. Validação real das rotas ocorre depois do deploy.
