import { describe, expect, it } from "vitest";
import { loggedInLoginDestination } from "./tablet-login-next";

describe("已登录时只把 /tablet 的 next 送回平板", () => {
  it("平板路径保留路径和查询串", () => {
    expect(loggedInLoginDestination("/tablet")).toEqual({
      pathname: "/tablet",
      search: "",
    });
    expect(loggedInLoginDestination("/tablet/batches/batch-1")).toEqual({
      pathname: "/tablet/batches/batch-1",
      search: "",
    });
    expect(loggedInLoginDestination("/tablet/inventory?lane=green")).toEqual({
      pathname: "/tablet/inventory",
      search: "?lane=green",
    });
  });

  it("其他 next 仍回 Web 首页，并丢掉查询串", () => {
    expect(loggedInLoginDestination(null)).toEqual({ pathname: "/", search: "" });
    expect(loggedInLoginDestination("/")).toEqual({ pathname: "/", search: "" });
    expect(loggedInLoginDestination("/inventory")).toEqual({ pathname: "/", search: "" });
    expect(loggedInLoginDestination("/settings/studio?tab=members")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("/tabletsomething")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("/tablet-extra")).toEqual({
      pathname: "/",
      search: "",
    });
  });

  it("不接受外站、协议相对路径和目录穿越", () => {
    expect(loggedInLoginDestination("https://evil.example/tablet")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("//evil.example/tablet")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("/tablet/../inventory")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("/tablet/%2e%2e/inventory")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(loggedInLoginDestination("/\\tablet")).toEqual({
      pathname: "/",
      search: "",
    });
  });
});
