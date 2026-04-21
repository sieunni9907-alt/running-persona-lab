class InMemorySessionStore {
  constructor() {
    this.sessions = new Map();
  }

  normalizeSessionId(rawSessionId) {
    const value = typeof rawSessionId === "string" ? rawSessionId.trim() : "";
    if (!value) {
      return "default";
    }

    if (!/^[a-zA-Z0-9_-]{6,120}$/.test(value)) {
      return "default";
    }

    return value;
  }

  getSession(sessionId) {
    const key = this.normalizeSessionId(sessionId);
    if (!this.sessions.has(key)) {
      this.sessions.set(key, []);
    }

    return {
      sessionId: key,
      turns: this.sessions.get(key),
    };
  }

  readTurns(sessionId) {
    return [...this.getSession(sessionId).turns];
  }

  appendTurn(sessionId, turn) {
    const session = this.getSession(sessionId);
    session.turns.push(turn);
    return [...session.turns];
  }

  clearSession(sessionId) {
    const session = this.getSession(sessionId);
    session.turns.length = 0;
  }
}

module.exports = { InMemorySessionStore };
