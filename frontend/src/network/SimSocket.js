// WebSocket client connecting to /ws/sim.
// Parses incoming position frames and writes to AppState.agents / AppState.stats.
// Auto-reconnect with exponential back-off on disconnect.
