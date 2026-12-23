import { describe, it, expect } from "vitest";
import type { SdkLoaders } from "@accordproject/template-engine/lib/llm";
import { sdkLoaders } from "../../ai-assistant/sdkLoaders";

type SdkProvider = keyof SdkLoaders;

const expectedExports: Partial<Record<SdkProvider, string>> = {
  openai: "default",
  ollama: "default",
  "openai-compatible": "default",
};

describe("sdkLoaders", () => {
  it("provides OpenAI SDK loaders for openai, ollama, and openai-compatible", () => {
    expect(Object.keys(sdkLoaders).sort()).toEqual(Object.keys(expectedExports).sort());
  });

  it.each(Object.entries(expectedExports))(
    "loads the %s SDK exposing %s",
    async (provider, exportName) => {
      const loader = sdkLoaders[provider as SdkProvider];
      expect(loader).toBeTypeOf("function");
      const mod = (await loader!()) as Record<string, unknown>;
      expect(mod[exportName]).toBeTypeOf("function");
    }
  );
});
