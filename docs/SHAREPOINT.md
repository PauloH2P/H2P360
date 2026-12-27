# Pastas das obras no SharePoint

Ao adjudicar um orçamento, a app copia a pasta-modelo (`2_PRODUCAO/2.1_IE/IE000 - NOME OBRA`, no site GESTAO) para o local escolhido
e guarda o link na obra. Copia tudo o que estiver na pasta-modelo, incluindo ficheiros: para mudar a estrutura das obras novas, altera-se essa pasta.

A app usa uma aplicação própria do Microsoft Entra, só com acesso de escrita ao site GESTAO. Sem ela configurada, a adjudicação funciona como antes, sem pasta.

## Configurar (administrador do Microsoft 365)

1. Em [entra.microsoft.com](https://entra.microsoft.com): **App registrations › New registration**. Nome `H2P360`, contas só desta organização, sem Redirect URI.
2. Copiar da página **Overview** o *Application (client) ID* e o *Directory (tenant) ID*.
3. **API permissions › Add a permission › Microsoft Graph › Application permissions**: escolher `Sites.Selected` e depois **Grant admin consent**.
4. **Certificates & secrets › New client secret**. Copiar logo o *Value* (só aparece uma vez) e anotar a data em que expira.
5. Dar à aplicação acesso ao site GESTAO. No [Graph Explorer](https://developer.microsoft.com/graph/graph-explorer), com a conta de administrador e a permissão `Sites.FullControl.All` consentida:

   `POST https://graph.microsoft.com/v1.0/sites/h2plusenergy.sharepoint.com,5a6f9e98-91e1-4cf3-8047-b293147d912a,dda54a20-cc9d-418f-a8d3-bed93c743945/permissions`

   ```json
   { "roles": ["write"], "grantedToIdentities": [{ "application": { "id": "CLIENT_ID", "displayName": "H2P360" } }] }
   ```

   Tem de responder `201 Created`.
6. Na app, **BACKOFFICE › Configurações › Pastas das obras · SharePoint**: preencher os dois IDs e o segredo. Não enviar o segredo por email nem por chat.

Referências: [permissões por site](https://learn.microsoft.com/graph/permissions-selected-overview), [cópia de pastas](https://learn.microsoft.com/graph/api/driveitem-copy).

## Documentos de obras, empresas e trabalhadores

Em **QAS › Documentação e Registos** (e nas fichas) os ficheiros largados são enviados para o site GESTAO e o documento fica com o link:

| De quem | Pasta |
|---|---|
| Obra | pasta da obra, subpasta `07.QAS/71_DOCUMENTAÇÃO` |
| Empresa | `3_QAS/3.4_SUBEMPREITEIROS/<empresa>/Empresa` |
| Trabalhador de um subempreiteiro | `3_QAS/3.4_SUBEMPREITEIROS/<empresa>/Trabalhadores/<nome>` |
| Trabalhador da H2P | a pasta dele em `3_QAS/3.2_RH/322_TRABALHADORES` |

Usa a pasta que já existir com esse nome (sem ligar a acentos, `_`, número à frente ou "Lda"); se não encontrar uma única, cria-a.
Nunca substitui nem apaga ficheiros. As duas pastas de base mudam-se em **BACKOFFICE › Configurações**. Cada ficheiro pode ter até 4 MB (limite do Vercel).

## Quem vê o quê

A aplicação vê o site GESTAO todo. Por isso a app só deixa navegar e criar dentro da pasta de topo do local proposto (`2_PRODUCAO`), a quem pode criar ou editar obras.
Nos documentos, só se escreve nas pastas da tabela acima. Para abrir o ficheiro, cada pessoa precisa de ter acesso a ele no SharePoint.
