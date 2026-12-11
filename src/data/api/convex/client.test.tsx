/** Tests for Client. */
import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConvexClientProvider } from "./client";

describe("ConvexClientProvider", () => {
  it("keeps the client available through StrictMode's effect replay", () => {
    render(
      <StrictMode>
        <ConvexClientProvider url="https://example.convex.cloud">
          <div>client mounted</div>
        </ConvexClientProvider>
      </StrictMode>,
    );

    expect(screen.getByText("client mounted")).toBeInTheDocument();
  });
});
