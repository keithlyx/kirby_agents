# Delivery Desk and Meeting Mode

Run `npm run test:e2e` for the hybrid desk and live privacy checks in
`tests/e2e/verify-kirby-agents.mjs`. The verifier uses Chrome CDP.

Open the Pavilion in the hybrid demo and check the Star Gate prompt,
deliverable links and category filters. Toggle Meeting Mode in the desk.
Check the privacy pill, masked prompt, hidden links and narrow viewport
overflow. Turn it off and verify links return. The live checks cover session
picker and title masking. Review the captured desk and privacy screenshots
in `tests/e2e/artifacts/`.

Meeting Mode applies to the browser UI. Server redaction is verified by
the HTTP and MCP tests in `tests/unit/redaction.test.mjs` and
`tests/unit/mcp-app-and-setup.test.mjs`.
