#!/usr/bin/env node
import { run } from '../src/cli/main.js';

// Setting exitCode, not calling exit(), lets pending output finish on Windows.
process.exitCode = await run(process.argv.slice(2));
