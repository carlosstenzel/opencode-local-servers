# @carlosstenzel/opencode-local-servers

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-local-servers)

Plugin de GUI para o **OpenCode Desktop** (o app desktop em Rust) que adiciona um painel **Servidores locais** na região lateral: lista os servidores de desenvolvimento abertos na máquina (porta, projeto, processo) e abre cada um no navegador com um clique.

A parte GUI usa a API atual de plugins do desktop (`plugin.toml` + `init.js` em CommonJS, contrato `1.21`). Não é mais o antigo bundle Electron/SolidJS `@opencode/plugin/gui`.

## Recursos

- Painel lateral compacto: título, chip com contagem de servidores dev e botão de atualizar; ponto de status, ícone de globo, nome do projeto (pasta do processo), porta em chip e uma linha de meta com o comando, PID e o **tempo ativo** do processo (há quanto tempo o servidor está rodando), além de três ações: copiar URL, parar e abrir.
- Clique na linha (ou no botão de abrir) abre `http://localhost:<porta>` no navegador padrão. O botão de copiar usa a área de transferência do app.
- Botão **Parar** (apenas em servidores dev com PID conhecido): pede confirmação e envia `SIGTERM` ao processo. O servidor só é parado se ainda estiver escutando exatamente na mesma porta do PID listado.
- Atualização automática a cada **8 segundos**, controlada pelo interruptor **Auto atualizar**. Ela pausa quando a janela está oculta e recarrega uma vez ao voltar; o botão **Recarregar** continua disponível para uso manual.
- Servidores dev online são marcados apenas por um **ponto verde** na linha; o restante da linha permanece neutro, e portas de sistema ficam atenuadas.
- Por padrão mostra só servidores **dev** (porta 3000–9999 com diretório do processo resolvido); **Ver tudo** inclui as demais portas em escuta.
- Estados de carregando, vazio e erro, além de toasts para copiar e parar.
- Entrada no menu `+` da região lateral, botão na barra de abas do painel e linha `Servidores: N` no menu de localização da sessão.
- Pill acima do compositor com os servidores dev: cada linha de servidor abre sua URL, e a linha **Abrir painel de servidores** abre o painel.
- Comandos na paleta: `Servidores locais: abrir painel`, `Servidores locais: recarregar` e `Servidores locais: parar um servidor` (escolhe na lista).
- Apenas tokens semânticos de tema (`bg-base`, `surface-hover`, `status-success`, `text-weak` etc.); claro/escuro e RTL ficam a cargo do host.
- Locales em inglês e português do Brasil (`gui/locales/en.json`, `gui/locales/pt.json`).

## Prévia

Imagem ilustrativa com nomes, portas e comandos fictícios (nenhum dado real):

![Painel lateral de servidores locais](docs/images/local-servers-panel.png)

## Requisitos

- OpenCode Desktop com API de plugins GUI contrato `1.21` (ou um host `1.x` mais novo).
- Linux com `ss` (iproute2), ou `lsof`/`netstat` disponíveis no PATH, além de `readlink`, `ps`, `printenv` e `kill`.

O plugin solicita a capacidade `process` porque usa o serviço `Process` do host para executar os comandos fixos de descoberta e controle (`ss`, `lsof`, `netstat`, `readlink`, `ps`, `printenv`, `kill`). Ele nunca executa comandos por shell e nunca passa dados da interface como argumentos. O app desktop pede confirmação na primeira execução e lista a capacidade solicitada.

## Instalação

Instale o pacote:

```sh
opencode plugin add @carlosstenzel/opencode-local-servers
```

Ou direto do GitHub:

```sh
opencode plugin add github:carlosstenzel/opencode-local-servers
```

O pacote expõe a pasta do plugin GUI em `./gui-experimental` → `gui/plugin.toml`; o app desktop carrega `gui/init.js`, `gui/process.js`, `gui/servers.js`, `gui/parsers.js`, `gui/locales/` e `gui/icons/` diretamente. Não há nada para compilar ou empacotar.

Para desenvolvimento local, inicie o desktop apontando para a pasta do plugin:

```sh
opencode-desktop --plugin-dir ./gui
```

Você também pode copiar a pasta `gui/` para `<data>/plugins/local-servers/` (no Linux segue XDG; `~/Library/Application Support/rune-opencode` no macOS; `%APPDATA%\rune-opencode` no Windows). Na primeira execução, aceite o aviso **Enable plugin "Local Servers"?**. `opencode-desktop --plugin-index` lista os plugins carregados e suas contribuições.

A entrada do servidor (`src/index.ts`) é intencionalmente mínima: a metade GUI da janela usa o serviço `Process` diretamente e não precisa de contraparte RPC no servidor.

## Como detecta as portas

Na metade GUI da janela do plugin, via `Process.RunAsync`, nesta ordem:

1. `ss -H -ltnp`
2. `lsof -nP -iTCP -sTCP:LISTEN -F pcn`
3. `netstat -ltnp`

Para cada PID executa `readlink -f /proc/<pid>/cwd` para descobrir a pasta do projeto, `ps -o etimes= -p <pid>` (com `ps -o etime=` como fallback) para o tempo ativo, e lê `HOME` (ou `USERPROFILE`) com `printenv`. Sem nenhuma das ferramentas de listagem a lista fica vazia (não gera erro).

O plugin não executa comandos arbitrários vindos da GUI. Abre apenas URLs `http(s)` validadas e, quando você confirma **Parar**, executa `kill -TERM <pid>` para o PID que continuava escutando na porta exibida como servidor dev — nunca a um PID de sistema, ao próprio OpenCode ou a processos sem associação com a lista atual. Depois de esperar 300 ms, lista novamente e informa se o servidor parou ou continua escutando.

> Processos de outros usuários (ex.: root) podem aparecer sem PID/nome, porque `ss`/`lsof` não mostram esses dados sem privilégio. No macOS não existe `/proc`, então os itens aparecem pelo nome do comando como "outras portas" e não podem ser parados pelo painel.

## Desenvolvimento

```sh
npm install
npm test
npm run typecheck
npm pack --dry-run
```

Não existe etapa de build da GUI: o app desktop carrega o código CommonJS em `gui/` diretamente. Use `opencode-desktop --plugin-dir ./gui` (ou `--plugin-hot` em um build de desenvolvimento) para testar mudanças. O código do plugin é verificado com `tsc --noEmit -p gui/tsconfig.json` contra as declarações do contrato de `@opencode/plugin`.

## Publicação

As versões são publicadas por tag; não execute `npm publish` manualmente. Veja [RELEASING.md](RELEASING.md) para o processo completo.

1. Escolha uma versão estável maior que o `latest` atual no npm.
2. Em um PR, execute `npm version X.Y.Z --no-git-tag-version`, que atualiza `package.json` e `package-lock.json`; mantenha o `version` de `gui/plugin.toml` em sincronia. Faça o merge somente depois que o CI passar.
3. Crie e envie a tag `vX.Y.Z` para o commit do merge.
4. O workflow de release valida a tag com `scripts/verify-release-version.mjs`, repete todas as verificações, publica via OIDC e cria a GitHub Release.
5. Verifique a versão/proveniência no npm e as notas da release.

### Configuração única do npm Trusted Publisher

Configure o Trusted Publisher do pacote com estes campos exatos:

- Owner: `carlosstenzel`
- Repositório: `opencode-local-servers`
- Workflow: `release.yml`
- Ambiente: nenhum (deixe vazio)
- Ação permitida: `npm publish`

Nenhum token npm de longa duração é usado. As versões no npm são imutáveis: uma versão que falhou não deve ser reutilizada com código-fonte diferente. Conclua a primeira publicação em até 2 dias após cadastrar o Trusted Publisher — o npm expira uma configuração que não completou uma primeira publicação nesse prazo.

O `prepack` executa `typecheck` e `test` antes de empacotar.

## Licença

MIT — veja `LICENSE`.
