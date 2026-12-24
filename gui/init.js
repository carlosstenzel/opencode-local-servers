const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const { createProcessBackend } = require("./process.js")
const { formatUptime, validateUrl } = require("./servers.js")

const PANEL_ID = "main"
const REFRESH_SECONDS = 8

function errorText(cause) {
  return cause && cause.message ? cause.message : String(cause)
}

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n")
  const Sessions = ctx.GetService("Sessions")
  const Process = ctx.GetService("Process")
  const Layout = ctx.GetService("Layout")
  const System = ctx.GetService("System")
  const Toast = ctx.GetService("Toast")
  const Dialog = ctx.GetService("Dialog")
  const App = ctx.GetService("App")

  const backend = createProcessBackend(Process, (seconds) => task.wait(seconds))
  const changed = ctx.CreateSignal()

  let servers = []
  let busy = false
  let loaded = false
  let error = ""
  let auto = true
  let showAll = false
  let visible = true
  let disposed = false
  let requestSeq = 0
  let timer = null

  function redraw() {
    if (!disposed) changed.Fire()
  }

  function localeId() {
    const locale = I18n.Locale()
    if (typeof locale === "string") return locale
    return locale && locale.id ? locale.id : ""
  }

  function devServers() {
    return servers.filter((server) => server.kind === "dev")
  }

  function uptimeText(server) {
    const value = formatUptime(server.uptimeSeconds)
    return value ? I18n.T("servers.uptime", { time: value }) : ""
  }

  function systemServers() {
    return servers.filter((server) => server.kind === "system")
  }

  function stopTimer() {
    if (timer != null) {
      task.cancel(timer)
      timer = null
    }
  }

  ctx.Disposing.Connect(() => {
    disposed = true
    stopTimer()
  })

  if (I18n.Changed && typeof I18n.Changed.Connect === "function") {
    I18n.Changed.Connect(() => redraw())
  }
  if (Sessions.RoutedChanged && typeof Sessions.RoutedChanged.Connect === "function") {
    Sessions.RoutedChanged.Connect(() => redraw())
  }

  if (App && App.VisibilityChanged && typeof App.VisibilityChanged.Connect === "function") {
    App.VisibilityChanged.Connect((nowVisible) => {
      const next = Boolean(nowVisible)
      if (next === visible) return
      visible = next
      if (visible) {
        if (auto) task.spawn(() => load(true))
        startTimer()
      } else {
        stopTimer()
      }
    })
  }

  async function load(silent = false) {
    if (disposed) return
    const current = ++requestSeq
    error = ""
    if (!silent) {
      busy = true
      redraw()
    }
    try {
      const next = await backend.list()
      if (disposed || current !== requestSeq) return
      servers = Array.isArray(next) ? next : []
    } catch (cause) {
      if (disposed || current !== requestSeq) return
      error = errorText(cause)
    }
    if (disposed || current !== requestSeq) return
    if (!silent) busy = false
    loaded = true
    redraw()
  }

  function startTimer() {
    stopTimer()
    if (disposed || !auto || !visible) return
    timer = task.delay(REFRESH_SECONDS, () => {
      timer = null
      if (disposed || !auto) return
      if (visible) task.spawn(() => load(true))
      startTimer()
    })
  }

  function setAuto(next) {
    const value = Boolean(next)
    if (auto === value) return
    auto = value
    if (auto) {
      if (visible) task.spawn(() => load(true))
      startTimer()
    } else {
      stopTimer()
    }
    redraw()
  }

  function openPanel(sessionId) {
    const id = sessionId || (Sessions.Routed() && Sessions.Routed().id) || ""
    if (!id) return
    Layout.OpenPanel(PANEL_ID, { sessionId: id })
  }

  async function openUrl(url) {
    const checked = validateUrl(url)
    if (!checked.ok) {
      error = checked.text
      redraw()
      Toast.Error(I18n.T("servers.open.failed"), checked.text)
      return
    }
    try {
      System.OpenExternal(checked.text)
    } catch (cause) {
      const message = errorText(cause)
      error = message
      redraw()
      Toast.Error(I18n.T("servers.open.failed"), message)
    }
  }

  async function copyUrl(server) {
    try {
      System.CopyText(server.url)
      Toast.Success(I18n.T("servers.copied"), server.url)
    } catch (cause) {
      Toast.Error(I18n.T("servers.copy.failed"), errorText(cause))
    }
  }

  function stopResultMessage(result) {
    if (result.code === "invalid") return I18n.T("servers.stop.invalid")
    if (result.code === "notFound") return I18n.T("servers.stop.notFound")
    if (result.code === "still") return I18n.T("servers.stop.still", { pid: result.pid, port: result.port })
    if (result.code === "ended") return I18n.T("servers.stop.ended", { pid: result.pid, port: result.port })
    if (result.error) return `${I18n.T("servers.stop.killFailed")}: ${result.error}`
    return I18n.T("servers.stop.killFailed")
  }

  async function stopServer(server) {
    if (!server.pid || server.kind !== "dev") return
    if (!Number.isInteger(server.pid) || server.pid <= 1) return
    const confirmed = await Dialog.ConfirmAsync({
      title: I18n.T("servers.stop.confirm", { port: server.port }),
      body: I18n.T("servers.stop.detail", {
        name: server.name,
        command: server.command || "-",
        pid: server.pid,
      }),
      confirmLabel: I18n.T("servers.stop"),
      cancelLabel: I18n.T("servers.cancel"),
      destructive: true,
    })
    if (!confirmed) return
    try {
      const result = await backend.stop(server.pid, server.port)
      const message = stopResultMessage(result)
      if (result.ok) Toast.Success(I18n.T("servers.stop.done"), message)
      else Toast.Error(I18n.T("servers.stop.failed"), message)
      await load()
    } catch (cause) {
      Toast.Error(I18n.T("servers.stop.failed"), errorText(cause))
      await load()
    }
  }

  function buildHeader(view, dev) {
    const children = [
      ui.text(I18n.T("servers.title"), {
        key: "title",
        size: 13,
        weight: "semibold",
        lineHeight: 18,
        color: "text-strong",
        grow: 1,
        truncate: true,
      }),
      ui.pill({
        key: "count",
        text: String(dev.length),
        help: I18n.T("servers.count", { count: dev.length }),
      }),
    ]
    if (busy) children.push(ui.loader({ key: "busy", size: 12 }))
    children.push(
      ui.iconButton({
        key: "refresh",
        icon: "refresh",
        variant: "ghost",
        size: "small",
        label: I18n.T("servers.refresh"),
        help: I18n.T("servers.refresh"),
        disabled: busy,
        onPress: view.Handler(() => {
          task.spawn(() => load())
        }),
      }),
    )
    return ui.row({ key: "header", w: "full", align: "center", gap: 6 }, children)
  }

  function buildAuto(view) {
    return ui.row({ key: "auto", w: "full", gap: 6, align: "center", px: 2 }, [
      ui.switch({
        key: "auto-switch",
        checked: auto,
        label: I18n.T("servers.auto"),
        onChange: view.Handler((event) => {
          if (event && typeof event.checked === "boolean") setAuto(event.checked)
          else setAuto(!auto)
        }),
      }),
      ui.text(I18n.T("servers.auto"), {
        key: "auto-label",
        size: 12,
        lineHeight: 16,
        color: "text-base",
        truncate: true,
      }),
      ui.text(I18n.T("servers.auto.hint"), {
        key: "hint",
        size: 11,
        lineHeight: 15,
        color: "text-weaker",
        grow: 1,
        truncate: true,
      }),
    ])
  }

  function buildError() {
    return ui.row(
      {
        key: "error",
        w: "full",
        gap: 6,
        align: "center",
        px: 8,
        py: 6,
        radius: 6,
        fill: "status-danger-bg",
        border: "status-danger",
        role: "alert",
      },
      [
        ui.icon("alert", { key: "icon", size: 14, color: "status-danger" }),
        ui.text(`${I18n.T("servers.error")}: ${error}`, {
          key: "message",
          size: 12,
          lineHeight: 16,
          color: "status-danger",
          grow: 1,
          wrap: true,
        }),
      ],
    )
  }

  function buildServerRow(view, server) {
    const meta = [server.command, server.pid ? `pid ${server.pid}` : "", uptimeText(server)]
      .filter(Boolean)
      .join(" · ")
    const labelChildren = [
      ui.text(server.name, {
        key: "name",
        size: 13,
        weight: "medium",
        lineHeight: 17,
        color: server.kind === "dev" ? "text-base" : "text-muted",
        truncate: true,
        help: server.name,
      }),
    ]
    if (meta) {
      labelChildren.push(
        ui.text(meta, {
          key: "meta",
          size: 11,
          lineHeight: 15,
          color: "text-weaker",
          truncate: true,
          help: meta,
        }),
      )
    }

    const actions = [
      ui.iconButton({
        key: "copy",
        icon: "copy",
        variant: "ghost",
        size: "small",
        label: I18n.T("servers.copy"),
        help: I18n.T("servers.copy"),
        onPress: view.Handler(() => {
          task.spawn(() => copyUrl(server))
        }),
      }),
    ]
    if (server.kind === "dev" && server.pid > 0) {
      actions.push(
        ui.iconButton({
          key: "stop",
          icon: "stop",
          variant: "ghost",
          size: "small",
          label: I18n.T("servers.stop"),
          help: I18n.T("servers.stop"),
          onPress: view.Handler(() => {
            task.spawn(() => stopServer(server))
          }),
        }),
      )
    }
    actions.push(
      ui.iconButton({
        key: "open",
        icon: "open",
        variant: "ghost",
        size: "small",
        label: I18n.T("servers.open"),
        help: I18n.T("servers.open"),
        onPress: view.Handler(() => {
          task.spawn(() => openUrl(server.url))
        }),
      }),
    )

    return ui.row(
      {
        key: `server-${server.id}`,
        w: "full",
        minH: 40,
        px: 2,
        py: 2,
        gap: 4,
        align: "center",
        radius: 6,
        hover: "surface-hover",
        hoverGroup: true,
        role: "listitem",
      },
      [
        ui.row(
          {
            key: "main",
            grow: 1,
            minW: 0,
            gap: 8,
            align: "center",
            px: 6,
            py: 4,
            radius: 4,
            cursor: "pointer",
            hover: "surface-hover",
            press: "surface-press",
            role: "button",
            label: `${I18n.T("servers.open")}: ${server.name}`,
            help: server.directory || server.url,
            onPress: view.Handler(() => {
              task.spawn(() => openUrl(server.url))
            }),
          },
          [
            ui.box({
              key: "dot",
              w: 8,
              h: 8,
              radius: 4,
              fill: server.kind === "dev" ? "status-success" : "icon-weaker",
            }),
            ui.icon("globe", {
              key: "icon",
              size: 16,
              color: server.kind === "dev" ? "icon-base" : "icon-weaker",
            }),
            ui.col({ key: "labels", grow: 1, minW: 0, gap: 1 }, labelChildren),
            ui.text(`:${server.port}`, {
              key: "port",
              size: 12,
              lineHeight: 16,
              color: "text-muted",
              mono: true,
              tabular: true,
            }),
          ],
        ),
        ui.row({ key: "actions", gap: 0, align: "center" }, actions),
      ],
    )
  }

  function buildEmpty() {
    return ui.col(
      { key: "empty", w: "full", grow: 1, center: true, gap: 6, pad: 16, role: "status" },
      [
        ui.icon("globe", { key: "icon", size: 28, color: "icon-weaker" }),
        ui.text(I18n.T("servers.empty"), {
          key: "text",
          size: 13,
          weight: "medium",
          color: "text-base",
          textAlign: "center",
          wrap: true,
        }),
        ui.text(I18n.T("servers.emptyHint"), {
          key: "hint",
          size: 12,
          lineHeight: 17,
          color: "text-muted",
          textAlign: "center",
          wrap: true,
        }),
      ],
    )
  }

  function buildPanel(view) {
    const dev = devServers()
    const system = systemServers()
    const children = [buildHeader(view, dev), buildAuto(view)]
    if (error) children.push(buildError())

    const content = []
    if (!loaded) {
      content.push(
        ui.col({ key: "loading", w: "full", pad: 16, gap: 8, center: true, role: "status" }, [
          ui.loader({ key: "loader", size: 20 }),
          ui.text(`${I18n.T("servers.title")}…`, {
            key: "text",
            size: 12,
            color: "text-muted",
            textAlign: "center",
          }),
        ]),
      )
    } else {
      if (dev.length === 0) {
        content.push(buildEmpty())
      } else {
        content.push(
          ui.col(
            { key: "dev", w: "full", gap: 2, role: "list" },
            dev.map((server) => buildServerRow(view, server)),
          ),
        )
      }
      if (showAll && system.length > 0) {
        content.push(
          ui.text(I18n.T("servers.system"), {
            key: "system-title",
            size: 11,
            weight: "semibold",
            lineHeight: 15,
            color: "text-weaker",
            pt: 6,
            px: 6,
          }),
        )
        content.push(
          ui.col(
            { key: "system", w: "full", gap: 2, role: "list" },
            system.map((server) => buildServerRow(view, server)),
          ),
        )
      }
      if (system.length > 0) {
        content.push(
          ui.row({ key: "more", w: "full", justify: "center" }, [
            ui.button({
              key: "toggle",
              text: showAll
                ? I18n.T("servers.showLess")
                : `${I18n.T("servers.showAll")} (${system.length})`,
              variant: "ghost",
              size: "small",
              onPress: view.Handler(() => {
                showAll = !showAll
                redraw()
              }),
            }),
          ]),
        )
      }
    }
    children.push(ui.col({ key: "content", w: "full", grow: 1, gap: 6, scrollY: true }, content))

    return ui.col(
      {
        key: "root",
        w: "full",
        h: "full",
        pad: 10,
        gap: 8,
        fill: "bg-base",
        role: "region",
        label: I18n.T("servers.title"),
      },
      children,
    )
  }

  ctx.AddPanel({
    id: PANEL_ID,
    title: I18n.T("servers.tab"),
    description: I18n.T("servers.title"),
    icon: "globe",
    order: 30,
    width: 300,
    launcher: false,
    fallback: true,
    mobile: { title: I18n.T("servers.tab"), order: 40, kind: "menu", icon: "globe" },
    render: (view) => {
      const signature = servers
        .map((server) =>
          [
            server.id,
            server.kind,
            server.name,
            server.port,
            server.pid,
            server.command,
            server.directory,
            server.uptimeSeconds,
          ].join(":"),
        )
        .join("|")
      const version = [changed.Version(), localeId(), loaded, busy, auto, showAll, error, signature].join(";")
      return view.Memo("panel", version, () => buildPanel(view))
    },
  })

  ctx.AddMenuItem({
    menu: "session.panel",
    id: "open",
    title: I18n.T("servers.openPanel"),
    order: 30,
    icon: "globe",
    opened: (sessionId) => Layout.PanelState(PANEL_ID, sessionId) !== "closed",
    run: (target) => {
      const id =
        typeof target === "string" && target ? target : (Sessions.Routed() && Sessions.Routed().id) || ""
      openPanel(id)
    },
  })

  ctx.AddSlot({
    id: "servers-panel-end",
    at: "session.panel.end",
    order: 30,
    render: (view, props) => {
      const sessionId = props.sessionId
      if (!sessionId) return null
      const open = Layout.PanelState(PANEL_ID, sessionId) !== "closed"
      return ui.iconButton({
        key: "servers-panel-button",
        icon: "globe",
        variant: "ghost",
        size: "small",
        label: I18n.T("servers.openPanel"),
        help: I18n.T("servers.openPanel"),
        pressed: open,
        onPress: view.Handler(() => openPanel(sessionId)),
      })
    },
  })

  ctx.AddSlot({
    id: "servers-location-menu",
    at: "session.location.menu",
    order: 30,
    render: (view, props) => {
      const count = devServers().length
      return ui.row(
        {
          key: "servers-location-row",
          w: "full",
          minH: 28,
          px: 10,
          py: 6,
          gap: 8,
          align: "center",
          radius: 6,
          role: "button",
          hover: "surface-hover",
          press: "surface-press",
          cursor: "pointer",
          onPress: view.Handler(() => openPanel(props.sessionId)),
        },
        [
          ui.icon("globe", { key: "icon", size: 14, color: "icon-weak" }),
          ui.text(I18n.T("servers.label", { count }), {
            key: "text",
            size: 13,
            color: "text-base",
            grow: 1,
            truncate: true,
          }),
        ],
      )
    },
  })

  ctx.AddComposerPill({
    id: "servers",
    order: 30,
    show: (props) => {
      const list = devServers()
      if (!list.length) return null
      const rows = list.map((server) => ({
        id: server.id,
        label: server.name,
        detail: [`:${server.port}`, uptimeText(server)].filter(Boolean).join(" · "),
        run: () => {
          task.spawn(() => openUrl(server.url))
        },
      }))
      rows.push({
        id: "open-panel",
        label: I18n.T("servers.openPanel"),
        icon: "globe",
        run: () => openPanel(props.sessionId),
      })
      return {
        label: I18n.T("servers.label", { count: list.length }),
        icon: "globe",
        title: I18n.T("servers.title"),
        rows,
      }
    },
    run: (props) => openPanel(props.sessionId),
  })

  ctx.AddCommand({
    id: "open",
    title: I18n.T("servers.command.open"),
    group: I18n.T("servers.tab"),
    order: 10,
    requiresSession: true,
    run: () => {
      const session = Sessions.Routed()
      if (session) openPanel(session.id)
    },
  })

  ctx.AddCommand({
    id: "refresh",
    title: I18n.T("servers.command.refresh"),
    group: I18n.T("servers.tab"),
    order: 20,
    run: () => {
      task.spawn(() => load())
    },
  })

  ctx.AddCommand({
    id: "stop",
    title: I18n.T("servers.command.stop"),
    group: I18n.T("servers.tab"),
    order: 30,
    run: () => {
      task.spawn(async () => {
        const options = devServers()
          .filter((server) => server.pid > 1)
          .map((server) => ({
            value: server.id,
            label: `${server.name} :${server.port}`,
            description: [server.command, `pid ${server.pid}`].filter(Boolean).join(" · "),
          }))
        if (!options.length) {
          Toast.Info(I18n.T("servers.title"), I18n.T("servers.empty"))
          return
        }
        const picked = await Dialog.SelectAsync({
          title: I18n.T("servers.stop"),
          options,
        })
        if (!picked) return
        const server = devServers().find((item) => item.id === picked)
        if (server) await stopServer(server)
      })
    },
  })

  task.spawn(() => load())
  startTimer()
})
