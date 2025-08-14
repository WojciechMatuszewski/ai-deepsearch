import { vi } from "vitest";

class AsyncLocalStorage {
  getStore() {
    return null;
  }
}

vi.stubGlobal("AsyncLocalStorage", AsyncLocalStorage);
