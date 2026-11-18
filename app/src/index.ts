import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { demarrer } from "./main";

demarrer(document.getElementById("app")!, {
  tauri: {
    invoke: <T>(commande: string) => invoke<T>(commande),
    listen: <T>(evenement: string, f: (e: { payload: T }) => void) => listen<T>(evenement, f),
  },
});
