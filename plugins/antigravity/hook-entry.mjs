#!/usr/bin/env node
import { runHookRelay } from "../../hooks/kirby-hook.mjs";

runHookRelay(process.argv.slice(2)).then(() => process.exit(0)).catch(() => process.exit(0));
