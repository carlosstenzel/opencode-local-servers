# @carlosstenzel/opencode-local-servers

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-local-servers)

Plugin de GUI para o **OpenCode Desktop (Electron)** que adiciona um painel **Servidores locais** na região lateral: lista os servidores de desenvolvimento abertos na máquina (porta, projeto, processo) e abre cada um no navegador com um clique.

> Não confundir com o OpenCode Rune: o Rune usa plugins Luau e não carrega a API `gui-experimental` deste pacote.

## O que faz

- Painel lateral compacto: indicador de status, ícone, nome do projeto (pasta do processo), porta em chip e três ações: copiar URL, parar e abrir.
- Clique na linha (ou no botão →) abre `http://localhost:<porta>` no navegador padrão. O botão de copiar usa a área de transferência do app.
- Botão **Parar** (apenas em servidores dev com PID conhecido): pede confirmação e envia `SIGTERM` ao processo. O servidor só é parado se ainda estiver escutando exatamente na mesma porta do PID listado.
- Atualização automática a cada **8 segundos**, controlada pelo interruptor **Auto** no cabeçalho. Ela pausa quando a janela está oculta e recarrega uma vez ao voltar; o botão **Recarregar** continua disponível para uso manual.
- Servidores dev online são marcados apenas por um **ponto verde** na linha; o restante do card permanece neutro, e portas de sistema ficam atenuadas.
- Por padrão mostra só servidores **dev** (porta 3000–9999 com diretório do processo resolvido); **Ver tudo** inclui as demais portas em escuta.
- Estados de carregando, vazio e erro, além de toasts para copiar/parar.
- Entrada no menu `+` da região lateral, botão na barra de abas do painel e linha `Servidores: N` no menu do projeto.
- Pílula acima do composer com os servidores dev (clique abre a URL).
- Comandos na paleta: `Local servers: open panel`, `Local servers: refresh` e `Local servers: stop a server` (escolhe na lista).
- Visual theme-aware: as cores derivam de `currentColor` via `color-mix`; o único destaque verde é o ponto de status, misturado ao tema.

## Prévia

Imagem ilustrativa com nomes, portas e comandos fictícios (nenhum dado real):

![Painel lateral de servidores locais](docs/images/local-servers-panel.svg)

## Como detecta as portas

No servidor do plugin (RPC `local-servers`), nesta ordem:

1. `ss -H -ltnp`
2. `lsof -nP -iTCP -sTCP:LISTEN -F pcn`
3. `netstat -ltnp`

Para cada PID lê `/proc/<pid>/cwd` para descobrir a pasta do projeto. Sem nenhuma dessas ferramentas a lista fica vazia (não gera erro).

O plugin não executa comandos arbitrários vindos da GUI. Abre apenas URLs `http(s)` validadas e, quando você confirma **Parar**, envia `SIGTERM` ao PID que continuava escutando na porta exibida — nunca a um PID de sistema, ao próprio OpenCode ou a processos sem associação com a lista atual.

> Processos de outros usuários (ex.: root) podem aparecer sem PID/nome, porque `ss`/`lsof` não mostram esses dados sem privilégio. No macOS não existe `/proc`, então os itens aparecem pelo nome do comando, como "outras portas".

## Requisitos

- OpenCode Desktop baseado em Electron com suporte a `@opencode/plugin/gui`.
- Linux com `ss` (iproute2), ou `lsof`/`netstat` disponíveis no PATH.

## Instalação

Instale pelo npm:

```sh
opencode plugin add @carlosstenzel/opencode-local-servers
```

Ou direto do GitHub (npm não é obrigatório):

```sh
opencode plugin add github:carlosstenzel/opencode-local-servers
```

Para conferir:

```sh
opencode plugin list
opencode plugin check
```

Ou adicione manualmente em `~/.config/opencode/opencode.json`:

```json
{
  "plugins": ["@carlosstenzel/opencode-local-servers"]
}
```

A parte GUI é o export `./gui-experimental`; o bundle `dist/gui-experimental.cjs` é gerado no `prepack`.

## Desenvolvimento

```sh
npm install
npm run typecheck
npm run build
```

Rebuild automático:

```sh
npm run dev
```

## Publicação

```sh
npm publish --access public
```

O `prepack` roda `typecheck` e `build` antes de empacotar.

## Licença

MIT — veja `LICENSE`.
