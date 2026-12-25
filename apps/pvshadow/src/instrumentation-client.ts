import { initBotId } from "botid/client/core";

// BotID Basic: invisible challenge for the public address lookup.
// The server checks the verdict in POST /api/geocode.
initBotId({
  protect: [{ path: "/api/geocode", method: "POST" }],
});
