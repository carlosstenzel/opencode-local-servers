import { Plugin } from "@opencode/plugin"

// Dev server discovery and controls live in the GUI window half (`gui/`).
// This entry only lets the plugin load cleanly on the server side.
export default Plugin.define({
  id: "local-servers",
  setup() {},
})
