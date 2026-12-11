/** Tests for Use turnstile. */
import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTurnstile, type UseTurnstileResult } from "./use-turnstile";

const TURNSTILE_SCRIPT_SELECTOR =
  'script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]';

interface CapturedRenderCall {
  readonly options: {
    readonly sitekey: string;
    readonly appearance?: string;
    readonly action?: string;
    readonly "refresh-expired"?: string;
    readonly "refresh-timeout"?: string;
    readonly callback?: (token: string) => void;
    readonly "expired-callback"?: () => void;
    readonly "error-callback"?: () => void;
    readonly "before-interactive-callback"?: () => void;
  };
}

function Harness({
  action,
  onReady,
}: {
  readonly action: string;
  readonly onReady: (api: UseTurnstileResult) => void;
}) {
  const api = useTurnstile(action);

  useEffect(() => {
    onReady(api);
  }, [api, onReady]);

  return <div data-testid="turnstile-host">{api.widget}</div>;
}

function renderTurnstileHarness(action = "reserve") {
  let latestApi!: UseTurnstileResult;
  const utils = render(
    <Harness
      action={action}
      onReady={(nextApi) => {
        latestApi = nextApi;
      }}
    />,
  );
  return {
    getApi: () => latestApi,
    ...utils,
  };
}

function createTurnstileApiMock(options?: {
  readonly autoSolveToken?: string;
  readonly autoError?: boolean;
}) {
  const renderCalls: Array<CapturedRenderCall> = [];
  const removedWidgetIds: Array<string> = [];
  const resetWidgetIds: Array<string> = [];
  let nextId = 0;

  const api = {
    render: (
      _container: HTMLElement,
      renderOptions: CapturedRenderCall["options"],
    ) => {
      nextId += 1;
      const widgetId = `widget-${nextId}`;
      renderCalls.push({ options: renderOptions });
      if (options?.autoError) {
        renderOptions["error-callback"]?.();
      } else if (options?.autoSolveToken !== undefined) {
        renderOptions.callback?.(options.autoSolveToken);
      }
      return widgetId;
    },
    reset: (widgetId: string) => {
      resetWidgetIds.push(widgetId);
    },
    remove: (widgetId: string) => {
      removedWidgetIds.push(widgetId);
    },
  };

  return { api, renderCalls, removedWidgetIds, resetWidgetIds };
}

async function resolveInjectedScriptWith(
  turnstileApi: NonNullable<Window["turnstile"]>,
) {
  await waitFor(() => {
    expect(document.querySelector(TURNSTILE_SCRIPT_SELECTOR)).not.toBeNull();
  });
  const script = document.querySelector<HTMLScriptElement>(
    TURNSTILE_SCRIPT_SELECTOR,
  );
  window.turnstile = turnstileApi;
  await act(async () => {
    script?.dispatchEvent(new Event("load"));
  });
}

describe("useTurnstile", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    delete window.turnstile;
    for (const node of document.querySelectorAll(TURNSTILE_SCRIPT_SELECTOR)) {
      node.remove();
    }
  });

  it("does not inject the Turnstile script or mount the widget while browsing", () => {
    const { getApi, getByTestId } = renderTurnstileHarness();

    expect(getApi().isEnabled).toBe(true);
    expect(getApi().isVerifying).toBe(false);
    expect(getApi().token).toBeNull();
    expect(getApi().widget).toBeNull();
    expect(getByTestId("turnstile-host")).toBeEmptyDOMElement();
    expect(document.querySelectorAll(TURNSTILE_SCRIPT_SELECTOR)).toHaveLength(0);
  });

  it("resolves null immediately in ensureToken when VITE_TURNSTILE_SITE_KEY is unset", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    const { getApi } = renderTurnstileHarness();

    expect(getApi().isEnabled).toBe(false);
    const token = await getApi().ensureToken();
    expect(token).toBeNull();
    expect(document.querySelectorAll(TURNSTILE_SCRIPT_SELECTOR)).toHaveLength(0);
  });

  it("loads the script once on arm() with interaction-only and manual refresh, caching the token", async () => {
    const mock = createTurnstileApiMock({ autoSolveToken: "tok-warm-1" });
    const { getApi } = renderTurnstileHarness("reserve");

    act(() => {
      getApi().arm();
      getApi().arm();
    });

    await resolveInjectedScriptWith(mock.api);

    await waitFor(() => {
      expect(getApi().token).toBe("tok-warm-1");
    });

    expect(document.querySelectorAll(TURNSTILE_SCRIPT_SELECTOR)).toHaveLength(1);
    expect(mock.renderCalls).toHaveLength(1);
    expect(mock.renderCalls[0]?.options.appearance).toBe("interaction-only");
    expect(mock.renderCalls[0]?.options["refresh-expired"]).toBe("manual");
    expect(mock.renderCalls[0]?.options["refresh-timeout"]).toBe("manual");
    expect(mock.renderCalls[0]?.options.action).toBe("reserve");
    expect(getApi().isVerifying).toBe(false);
  });

  it("auto-arms on ensureToken(), resolves in one call, and returns cached token immediately on repeat call", async () => {
    const mock = createTurnstileApiMock();
    const { getApi } = renderTurnstileHarness("waitlist");

    let pendingPromise!: Promise<string | null>;
    act(() => {
      pendingPromise = getApi().ensureToken();
    });

    expect(getApi().isVerifying).toBe(true);

    await resolveInjectedScriptWith(mock.api);
    await waitFor(() => {
      expect(mock.renderCalls).toHaveLength(1);
    });

    act(() => {
      mock.renderCalls[0]?.options.callback?.("tok-once-123");
    });

    const firstToken = await pendingPromise;
    expect(firstToken).toBe("tok-once-123");
    await waitFor(() => {
      expect(getApi().isVerifying).toBe(false);
    });

    const repeatToken = await getApi().ensureToken();
    expect(repeatToken).toBe("tok-once-123");
    expect(mock.renderCalls).toHaveLength(1);
  });

  it("resolves null on widget error without hanging", async () => {
    const mock = createTurnstileApiMock({ autoError: true });
    const { getApi } = renderTurnstileHarness();

    let pendingPromise!: Promise<string | null>;
    act(() => {
      pendingPromise = getApi().ensureToken();
    });

    expect(getApi().isVerifying).toBe(true);
    await resolveInjectedScriptWith(mock.api);

    const token = await pendingPromise;
    expect(token).toBeNull();
    await waitFor(() => {
      expect(getApi().isVerifying).toBe(false);
    });
  });

  it("resolves null on 15s timeout without hanging", async () => {
    vi.useFakeTimers();
    const mock = createTurnstileApiMock();
    window.turnstile = mock.api;
    const { getApi } = renderTurnstileHarness();

    let pendingPromise!: Promise<string | null>;
    act(() => {
      pendingPromise = getApi().ensureToken();
    });

    expect(getApi().isVerifying).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    const token = await pendingPromise;
    expect(token).toBeNull();
    expect(getApi().isVerifying).toBe(false);

    let retryPromise!: Promise<string | null>;
    await act(async () => {
      retryPromise = getApi().ensureToken();
    });
    expect(mock.resetWidgetIds).toEqual(["widget-1"]);
    act(() => {
      mock.renderCalls[0]?.options.callback?.("tok-after-timeout");
    });
    expect(await retryPromise).toBe("tok-after-timeout");
  });

  it("extends timeout to 60s when Cloudflare triggers an interactive challenge", async () => {
    vi.useFakeTimers();
    const mock = createTurnstileApiMock();
    window.turnstile = mock.api;
    const { getApi } = renderTurnstileHarness();

    let pendingPromise!: Promise<string | null>;
    await act(async () => {
      pendingPromise = getApi().ensureToken();
    });

    act(() => {
      mock.renderCalls[0]?.options["before-interactive-callback"]?.();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(25_000);
    });
    expect(getApi().isVerifying).toBe(true);

    act(() => {
      mock.renderCalls[0]?.options.callback?.("tok-interactive-ok");
    });
    expect(await pendingPromise).toBe("tok-interactive-ok");
    expect(getApi().isVerifying).toBe(false);
  });

  it("clears token and removes widget on reset() so no idle refresh runs, then re-arms cleanly on next ensureToken()", async () => {
    let solveCounter = 0;
    const mock = createTurnstileApiMock();
    mock.api.render = (
      _container: HTMLElement,
      renderOptions: CapturedRenderCall["options"],
    ) => {
      solveCounter += 1;
      const widgetId = `widget-${solveCounter}`;
      mock.renderCalls.push({ options: renderOptions });
      renderOptions.callback?.(`tok-cycle-${solveCounter}`);
      return widgetId;
    };

    const { getApi, getByTestId } = renderTurnstileHarness();

    let firstPromise!: Promise<string | null>;
    act(() => {
      firstPromise = getApi().ensureToken();
    });
    await resolveInjectedScriptWith(mock.api);
    expect(await firstPromise).toBe("tok-cycle-1");

    act(() => {
      getApi().reset();
    });

    expect(getApi().token).toBeNull();
    expect(getApi().widget).toBeNull();
    expect(getByTestId("turnstile-host")).toBeEmptyDOMElement();
    expect(mock.removedWidgetIds).toEqual(["widget-1"]);

    let secondPromise!: Promise<string | null>;
    await act(async () => {
      secondPromise = getApi().ensureToken();
    });

    expect(await secondPromise).toBe("tok-cycle-2");
    expect(mock.renderCalls).toHaveLength(2);
  });
});
