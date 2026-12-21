import { describe, expect, it } from "vitest";
import {
  LOCAL_ROAST_API_ENFORCES_ROLE,
  canReadRecipeDetails,
  canWriteBusiness,
} from "./studio-roles";

describe("studio role gates", () => {
  it("lets owner, manager and roaster write, and blocks viewer", () => {
    expect(canWriteBusiness("owner")).toBe(true);
    expect(canWriteBusiness("manager")).toBe(true);
    expect(canWriteBusiness("roaster")).toBe(true);
    expect(canWriteBusiness("viewer")).toBe(false);
    expect(canWriteBusiness(null)).toBe(false);
  });

  it("hides recipe details from viewer", () => {
    expect(canReadRecipeDetails("roaster")).toBe(true);
    expect(canReadRecipeDetails("viewer")).toBe(false);
  });

  it("records that local roast APIs do not enforce the role", () => {
    expect(LOCAL_ROAST_API_ENFORCES_ROLE).toBe(false);
  });
});

it("sales cannot write the general ledger or read recipes", () => {
  expect(canWriteBusiness("sales")).toBe(false);
  expect(canReadRecipeDetails("sales")).toBe(false);
});
