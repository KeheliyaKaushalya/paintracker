import { expect, test, type Page } from "@playwright/test";
import {
  freshState,
  jwt,
  installMockBackend,
  ME,
  NURSE2,
  P1,
  type MockState,
} from "./mockBackend";
import { MIN_PASSWORD_LENGTH } from "../src/domain/clinical/constants";

let state: MockState;

// ============================================================
// TEST HELPERS
// ============================================================

async function start(page: Page, over: Partial<MockState> = {}) {
  state = { ...freshState(), ...over };

  if (over.role === "admin") {
    state.profiles[0].role = "admin";
  }

  if (over.active === false) {
    state.profiles[0].active = false;
    state.profiles[0].account_status = "pending";
  }

  await installMockBackend(page, state);
}

async function login(page: Page, openBoard = true) {
  await page.goto("/");

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Email").fill("nurse@example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct-horse");

  await page.getByRole("button", { name: "Sign in" }).click();

  if (openBoard) {
    await expect(
      page.getByRole("heading", { name: "Clinical Dashboard" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Patients", exact: true }).click();
  }
}

async function expandPatientGroups(page: Page) {
  await page
    .getByRole("button", {
      name: "Expand All",
      exact: true,
    })
    .click();
}

async function collapsePatientGroups(page: Page) {
  await page
    .getByRole("button", {
      name: "Collapse All",
      exact: true,
    })
    .click();
}

async function openPatient(page: Page, name: string, ward: string) {
  await page.getByPlaceholder("Search name or BHT").fill(name);

  await page
    .getByRole("link", {
      name: `${name}, ${ward}`,
      exact: true,
    })
    .click();
}

async function expandDischargedGroups(page: Page) {
  const groups = page.locator("details.acc:not([open])");

  while ((await groups.count()) > 0) {
    await groups.first().locator("summary").click();
  }
}

// ============================================================
// AUTHENTICATION
// ============================================================

test("logged-out visitors are sent to the login page", async ({ page }) => {
  await start(page);

  await page.goto("/patients/" + P1);

  await expect(page).toHaveURL(/\/login/);

  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
});

test("wrong password is refused, right password shows the board", async ({
  page,
}) => {
  await start(page);

  await page.goto("/");

  await page.getByLabel("Email").fill("nurse@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong");

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toContainText("not correct");

  await page.getByLabel("Password", { exact: true }).fill("correct-horse");

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", {
      name: "Clinical Dashboard",
    }),
  ).toBeVisible();

  await page
    .getByRole("link", {
      name: "Patients",
      exact: true,
    })
    .click();

  await expect(page.getByRole("heading", { name: "Patients" })).toBeVisible();

  await expect(page.getByText("2 active patients")).toBeVisible();

  await expect(page.locator(".patient-group-header").first()).toBeVisible();

  await expect(
    page.getByText("Demo Patient One", {
      exact: true,
    }),
  ).toHaveCount(0);

  await expandPatientGroups(page);

  await expect(
    page.getByText("Demo Patient One", {
      exact: true,
    }),
  ).toBeVisible();

  await expect(page.getByText(/^Urgent review$/i).first()).toBeVisible();
});

test("an unapproved user sees only the waiting screen", async ({ page }) => {
  await start(page, { active: false });

  await login(page, false);

  await expect(
    page.getByRole("heading", {
      name: "Waiting for approval",
    }),
  ).toBeVisible();

  await expect(page.getByText("Demo Patient One")).toHaveCount(0);
});

// ============================================================
// PATIENT BOARD AND SEARCH
// ============================================================

test("board search and category filter work", async ({ page }) => {
  await start(page);
  await login(page);

  const search = page.getByPlaceholder("Search name or BHT");

  await search.fill("0002");

  await expect(page.getByText("Demo Patient Two")).toBeVisible();

  await expect(page.getByText("Demo Patient One")).toHaveCount(0);

  await search.fill("");

  await page
    .getByRole("tab", {
      name: /Difficult airway/i,
    })
    .click();

  await expect(page.getByText("No patients match these filters")).toBeVisible();
});

// ============================================================
// PATIENT DETAILS
// ============================================================

test("patient page shows alerts, medications, chart and rounds", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await expect(
    page.getByRole("heading", {
      name: "Demo Patient One",
    }),
  ).toBeVisible();

  await expect(page.getByText("Keep catheter until reviewed")).toBeVisible();

  await expect(
    page.getByRole("cell", {
      name: "Paracetamol",
    }),
  ).toBeVisible();

  await expect(page.locator(".chart-wrap canvas").first()).toBeVisible();

  await expect(page.getByTestId("round-item")).toHaveCount(2);
});

// ============================================================
// PAIN ROUNDS
// ============================================================

test("adding a pain round: warns about severe pain, saves, records the right values", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await page.getByRole("link", { name: /^Pain round$/i }).click();

  await page
    .getByRole("button", {
      name: "Rest pain 3 out of 10",
    })
    .click();

  await page
    .getByRole("button", {
      name: "Movement pain 8 out of 10",
    })
    .click();

  await expect(page.getByText("8 - Severe ▲")).toBeVisible();

  await page.getByLabel("SpO2 %").fill("92");
  await page.getByLabel("BP (120/80)").fill("128/82");

  await expect(page.getByText("Please double-check")).toBeVisible();

  await expect(page.getByText("SpO2 92% is low")).toBeVisible();

  await page
    .getByRole("button", {
      name: /^Urgent review$/i,
    })
    .click();

  await page.getByRole("button", { name: "Save round" }).click();

  await expect(
    page.getByRole("heading", {
      name: "Demo Patient One",
    }),
  ).toBeVisible();

  await expect(page.getByTestId("round-item")).toHaveCount(3);

  await expect(page.getByText("Movement 8 ▲ Severe")).toBeVisible();

  const saved = state.rounds.at(-1)!;

  expect(saved).toMatchObject({
    kind: "pain",
    pain_rest: 3,
    pain_move: 8,
    spo2: 92,
    bp_sys: 128,
    bp_dia: 82,
    created_by: ME,
    tags: ["Urgent review"],
  });
});

test("typos are blocked with a clear message and nothing is sent", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await page.getByRole("link", { name: /^Pain round$/i }).click();

  const before = state.rounds.length;

  await page.getByRole("button", { name: "Save round" }).click();

  await expect(page.getByText("Choose a rest pain score")).toBeVisible();

  await page
    .getByRole("button", {
      name: "Rest pain 3 out of 10",
    })
    .click();

  await page
    .getByRole("button", {
      name: "Movement pain 4 out of 10",
    })
    .click();

  await page.getByLabel("SpO2 %").fill("980");

  await page.getByRole("button", { name: "Save round" }).click();

  await expect(page.getByText(/SpO2 must be between 0 and 100/)).toBeVisible();

  expect(state.rounds.length).toBe(before);
});

test("correcting a round keeps the original as an earlier version", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await page.getByRole("link", { name: "Correct this round" }).first().click();

  await expect(
    page.getByRole("heading", {
      name: "Correct round",
    }),
  ).toBeVisible();

  await page
    .getByRole("button", {
      name: "Movement pain 2 out of 10",
    })
    .click();

  await page.getByRole("button", { name: "Save correction" }).click();

  await expect(page.getByTestId("round-item")).toHaveCount(2);

  await expect(page.getByText("Corrected")).toBeVisible();

  await page.getByText(/Earlier version/).click();

  await expect(state.rounds).toHaveLength(3);

  expect(state.rounds.at(-1)!.amended_of).toBeTruthy();
});

// ============================================================
// OFFLINE SYNCHRONIZATION
// ============================================================

test("offline: the round is kept on the phone, flagged as unsent, then sent by itself when the connection returns", async ({
  page,
  context,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await page.getByRole("link", { name: /^Pain round$/i }).click();

  await page
    .getByRole("button", {
      name: "Rest pain 1 out of 10",
    })
    .click();

  await page
    .getByRole("button", {
      name: "Movement pain 2 out of 10",
    })
    .click();

  state.offline = true;

  await context.setOffline(true);

  const before = state.rounds.length;

  await page.getByRole("button", { name: "Save round" }).click();

  await expect(page.getByText(/NOT YET SENT/)).toBeVisible();

  await expect(page.getByText("1 entry not yet sent.")).toBeVisible();

  expect(state.rounds.length).toBe(before);

  state.offline = false;

  await context.setOffline(false);

  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  await expect(page.getByText(/not yet sent/)).toHaveCount(0);

  expect(state.rounds.length).toBe(before + 1);

  expect(state.rounds.at(-1)).toMatchObject({
    pain_rest: 1,
    pain_move: 2,
    created_by: ME,
  });
});

test('offline: if the phone is online but the server is still down, the entry stays and "Send now" works later', async ({
  page,
  context,
}) => {
  await start(page);
  await login(page);

  await openPatient(page, "Demo Patient One", "7A");

  await page.getByRole("link", { name: /^Pain round$/i }).click();

  await page
    .getByRole("button", {
      name: "Rest pain 4 out of 10",
    })
    .click();

  await page
    .getByRole("button", {
      name: "Movement pain 5 out of 10",
    })
    .click();

  state.offline = true;

  await context.setOffline(true);

  const before = state.rounds.length;

  await page.getByRole("button", { name: "Save round" }).click();

  await expect(page.getByText("1 entry not yet sent.")).toBeVisible();

  await context.setOffline(false);

  await page.waitForTimeout(800);

  await expect(page.getByText("1 entry not yet sent.")).toBeVisible();

  expect(state.rounds.length).toBe(before);

  state.offline = false;

  await page.getByRole("button", { name: "Send now" }).click();

  await expect(page.getByText(/not yet sent/)).toHaveCount(0);

  expect(state.rounds.length).toBe(before + 1);
});

// ============================================================
// PATIENT ADMISSION
// ============================================================

test("adding a patient with an epidural and a medication", async ({ page }) => {
  await start(page);
  await login(page);

  await page.getByRole("link", { name: /^Add patient$/i }).click();

  await page.getByRole("button", { name: /^Add patient$/i }).click();

  await expect(page.getByText("Name is required")).toBeVisible();

  await expect(page.getByText("BHT number is required")).toBeVisible();

  await page.getByLabel("Full Name").fill("Fresh Patient");

  await page.getByLabel("BHT number").fill("NEW/001");

  await page.getByLabel("Ward", { exact: true }).fill("7A");

  await page.getByLabel("Age").fill("55");

  await page
    .locator("summary", {
      hasText: /Pain management/i,
    })
    .click();

  await page.getByRole("button", { name: "Epidural" }).click();

  await page.getByLabel(/Level/).fill("T10-T11");

  await page
    .getByRole("button", {
      name: /Add medication/i,
    })
    .click();

  await page.getByLabel("Dose", { exact: true }).fill("1 g");

  await page.getByRole("button", { name: /^Add patient$/i }).click();

  await expect(
    page.getByRole("heading", {
      name: "Fresh Patient",
    }),
  ).toBeVisible();

  await expect(page.getByText("Epidural T10-T11").first()).toBeVisible();

  await expect(
    page.getByRole("cell", {
      name: "Paracetamol",
    }),
  ).toBeVisible();

  expect(state.patients.at(-1)).toMatchObject({
    bht: "NEW/001",
    age: 55,
    has_epidural: true,
    ep_level: "T10-T11",
    created_by: ME,
  });
});

test("a duplicate BHT is explained in plain words", async ({ page }) => {
  await start(page);
  await login(page);

  await page.getByRole("link", { name: /^Add patient$/i }).click();

  await page.getByLabel("Full Name").fill("Someone");

  await page.getByLabel("BHT number").fill("DEMO/0001");

  await page.getByLabel("Ward", { exact: true }).fill("7A");

  await page.getByRole("button", { name: /^Add patient$/i }).click();

  await expect(
    page.getByText("A patient with that BHT number already exists."),
  ).toBeVisible();
});

// ============================================================
// DISCHARGE AND READMISSION
// ============================================================

test("discharge moves a patient to the Discharged list and back", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await expandPatientGroups(page);

  await page
    .getByText("Demo Patient Two", {
      exact: true,
    })
    .click();

  await page
    .getByRole("button", {
      name: "Discharge patient",
    })
    .click();

  await page
    .getByRole("button", {
      name: "Discharge",
      exact: true,
    })
    .click();

  await expect(page.getByText("1 active patients")).toBeVisible();

  await page.getByRole("link", { name: "Discharged" }).click();

  await expect(page.locator("details.acc").first()).toBeVisible();

  await expandDischargedGroups(page);

  await expect(
    page.getByText("Demo Patient Two", {
      exact: true,
    }),
  ).toBeVisible();

  await page
    .getByText("Demo Patient Two", {
      exact: true,
    })
    .click();

  await page
    .getByRole("button", {
      name: "Return to Board",
    })
    .first()
    .click();

  await page
    .getByRole("button", {
      name: "Return to Board",
    })
    .last()
    .click();

  await page
    .getByRole("link", {
      name: "Patients",
      exact: true,
    })
    .click();

  await expect(page.getByText("2 active patients")).toBeVisible();

  await expandPatientGroups(page);

  await expect(
    page.getByText("Demo Patient Two", {
      exact: true,
    }),
  ).toBeVisible();
});

// ============================================================
// THEME
// ============================================================

test("light and dark mode: correct theme colors, remembered after reload", async ({
  page,
}) => {
  await start(page);

  await page.emulateMedia({
    colorScheme: "light",
  });

  await login(page);

  await expect(
    page.getByRole("heading", {
      name: "Patients",
    }),
  ).toBeVisible();

  const bg = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  expect(await bg()).toBe("rgb(247, 249, 252)");

  await page
    .getByRole("button", {
      name: "Switch to dark mode",
    })
    .click();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  expect(await bg()).toBe("rgb(16, 24, 32)");

  await page.reload();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("link", { name: "Your profile" }).click();

  await page
    .getByRole("button", {
      name: "Light",
      exact: true,
    })
    .click();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "System" }).click();

  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

// ============================================================
// ROLE-BASED ACCESS CONTROL
// ============================================================

test("a nurse does not see Team and is blocked from its address", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await expect(page.getByRole("link", { name: "Team" })).toHaveCount(0);

  await page.getByRole("link", { name: "Your profile" }).click();

  await page.goto("/team");

  await expect(page.getByText("Administrators only")).toBeVisible();
});

test("an admin sees Team and can approve a waiting user", async ({ page }) => {
  await start(page, { role: "admin" });

  await login(page);

  await page.getByRole("link", { name: "Team" }).click();

  await page.getByRole("button", { name: /^Pending/ }).click();
  await expect(page.getByText("Nurse Pending", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Actions for Nurse Pending" }).click();

  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Approve", exact: true })
    .click();

  await expect
    .poll(() => state.profiles.find((p) => p.id === NURSE2)!.active)
    .toBe(true);

  await expect(page.getByText("Waiting for approval")).toHaveCount(0);
});

test("Team filters, action menu and permanent deletion require explicit confirmation", async ({
  page,
}) => {
  await start(page, { role: "admin" });
  const target = state.profiles.find((p) => p.id === NURSE2)!;
  target.account_status = "suspended";
  await login(page);
  await page.getByRole("link", { name: "Team" }).click();
  await expect(page.getByText("Nurse Pending", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Missing profile/ }),
  ).toHaveCount(0);
  const archive = page.locator(
    'details[aria-label="Deleted accounts archive"]',
  );
  await expect(archive).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: /^Suspended/ }).click();
  await expect(page.getByText("Nurse Pending", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Actions for Nurse Pending" }).click();
  await expect(
    page.getByRole("button", { name: "Reactivate", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Permanently delete", exact: true })
    .click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", {
    name: "Permanently delete",
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(target.auth_deleted).toBeFalsy();
  await page.getByRole("button", { name: "Actions for Nurse Pending" }).click();
  await page
    .getByRole("button", { name: "Permanently delete", exact: true })
    .click();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect.poll(() => target.auth_deleted).toBe(true);
  const liveCard = page.getByRole("article", {
    name: "Account for Nurse Pending",
    exact: true,
  });
  await expect(liveCard).toHaveCount(0);
  await expect(archive.locator(".deleted-account-count")).toHaveText("1");
  const archived = archive.getByText("Nurse Pending", { exact: true });
  await expect(archived).not.toBeVisible();
  await archive.locator("summary").click();
  await expect(archived).toBeVisible();
  await expect(
    archive.getByRole("button", { name: /Actions for/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /^All/ }).click();
  await expect(liveCard).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /^All/ }).click();
  await expect(liveCard).toHaveCount(0);
  await expect(archive.locator(".deleted-account-count")).toHaveText("1");
  await expect(archived).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Actions for Dr. Test User" }),
  ).toHaveCount(0);
});

// ============================================================
// USER PROFILE
// ============================================================

test("a user with no name is nudged to add one, and it shows up after saving", async ({
  page,
}) => {
  await start(page);

  state.profiles[0].full_name = "";

  await login(page);

  await expect(
    page.getByText("Add your name so rounds show who recorded them."),
  ).toBeVisible();

  await page.getByRole("link", { name: "Add name" }).click();

  await page.getByLabel(/Your name/).fill("Dr. A. Silva");

  await page.getByRole("button", { name: "Save name" }).click();

  await expect(page.getByText("Name saved")).toBeVisible();

  expect(state.profiles[0].full_name).toBe("Dr. A. Silva");

  await page
    .getByRole("link", {
      name: "Patients",
      exact: true,
    })
    .click();

  await expect(
    page.getByText("Add your name so rounds show who recorded them."),
  ).toHaveCount(0);
});

test("changing your password: too short and mismatched are refused, then it works", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await page.getByRole("link", { name: "Your profile" }).click();

  await page.getByLabel("New password", { exact: true }).fill("short");

  await page.getByRole("button", { name: "Change password" }).click();

  await expect(
    page.getByText(`Use at least ${MIN_PASSWORD_LENGTH} characters.`),
  ).toBeVisible();

  await page
    .getByLabel("New password", { exact: true })
    .fill("a-long-new-passphrase");

  await page.getByLabel("Type it again").fill("something-different-1");

  await page.getByRole("button", { name: "Change password" }).click();

  await expect(page.getByText("The two passwords do not match.")).toBeVisible();

  await page.getByLabel("Type it again").fill("a-long-new-passphrase");
  await page
    .getByLabel("Current password", { exact: true })
    .fill("correct-horse");

  await page.getByRole("button", { name: "Change password" }).click();

  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();

  expect(state.password).toBe("a-long-new-passphrase");
});

// ============================================================
// RESPONSIVE LAYOUT
// ============================================================

test("no sideways scrolling on a phone, on the main screens", async ({
  page,
}) => {
  await start(page);
  await login(page);

  for (const path of [
    "/",
    "/patients",
    "/patients/" + P1,
    "/patients/new",
    "/patients/" + P1 + "/round",
    "/profile",
    "/shifts",
  ]) {
    await page.goto(path);

    await page.waitForLoadState("networkidle");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );

    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);

    // Verify the expanded patient groups as well.
    if (path === "/patients") {
      await expandPatientGroups(page);

      await expect(page.locator(".pcard")).toHaveCount(2);

      const expandedOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );

      expect(
        expandedOverflow,
        "horizontal overflow with expanded patient groups",
      ).toBeLessThanOrEqual(1);
    }
  }
});

// ============================================================
// SESSION MANAGEMENT
// ============================================================

test("signs out after being idle", async ({ page }) => {
  await page.clock.install();

  await start(page);
  await login(page);

  await expect(page.getByRole("heading", { name: "Patients" })).toBeVisible();

  await page.clock.runFor(6 * 60 * 1000);

  await expect(page).toHaveURL(/\/login/);
});

// ============================================================
// CLINICAL DASHBOARD
// ============================================================

test("dashboard overview, alerts, ward filtering and refresh", async ({
  page,
}) => {
  await start(page);

  await login(page, false);

  await expect(page).toHaveURL(/\/dashboard$/);

  const alerts = page.getByRole("button", {
    name: /Clinical Alerts/,
  });

  await expect(alerts).toHaveAttribute("aria-expanded", "false");

  await alerts.click();

  await expect(alerts).toHaveAttribute("aria-expanded", "true");

  await page
    .getByRole("button", {
      name: "Not assessed",
      exact: true,
    })
    .click();

  await expect(
    page.getByRole("button", {
      name: "Not assessed",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");

  await alerts.click();

  await expect(alerts).toHaveAttribute("aria-expanded", "false");

  const metrics = page.locator(".overview-metric");

  await expect(
    metrics.filter({ hasText: "Active patients" }).locator("strong"),
  ).toHaveText("2");

  const ward = page.getByLabel("Dashboard ward");

  await ward.selectOption("7A");

  await expect(
    metrics.filter({ hasText: "Active patients" }).locator("strong"),
  ).toHaveText("1");

  await page
    .getByRole("button", {
      name: "Refresh panel",
    })
    .click();

  await expect(
    page.getByText("Data refreshed", {
      exact: true,
    }),
  ).toBeVisible();

  await expect(ward).toHaveValue("7A");

  await expect(
    metrics.filter({ hasText: "Active patients" }).locator("strong"),
  ).toHaveText("1");

  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
});

// ============================================================
// RIB FRACTURE
// ============================================================

test("rib fracture admission and editing preserve structured details", async ({
  page,
}) => {
  await start(page);
  await login(page);

  await page.getByRole("link", { name: /^Add patient$/i }).click();

  await page.getByLabel("Full Name").fill("Rib Test Patient");

  await page.getByLabel("BHT number").fill("RIB/001");

  await page.getByLabel("Ward", { exact: true }).fill("7A");

  await page
    .locator("summary", {
      hasText: /Patient category/i,
    })
    .click();

  await page
    .getByRole("button", {
      name: /^Rib fracture$/i,
    })
    .click();

  await page
    .getByRole("group", {
      name: "Reason",
      exact: true,
    })
    .getByRole("button", {
      name: "Other",
      exact: true,
    })
    .click();

  await page.getByLabel("Other reason", { exact: true }).fill("Sports injury");

  const right = page.getByRole("group", {
    name: "Fractured ribs — Right (R)",
  });

  const left = page.getByRole("group", {
    name: "Fractured ribs — Left (L)",
  });

  await right
    .getByRole("button", {
      name: "7",
      exact: true,
    })
    .click();

  await right
    .getByRole("button", {
      name: "4",
      exact: true,
    })
    .click();

  await left
    .getByRole("button", {
      name: "5",
      exact: true,
    })
    .click();

  await page
    .getByRole("button", {
      name: "Pneumothorax",
      exact: true,
    })
    .click();

  await page
    .getByLabel("Other injury", { exact: true })
    .fill("Additional finding");

  await page.getByRole("button", { name: /^Add patient$/i }).click();

  await expect(
    page.getByRole("heading", {
      name: /^Rib fracture details$/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByText("Bilateral", {
      exact: true,
    }),
  ).toBeVisible();

  expect(state.patients.at(-1)).toMatchObject({
    rib_reason: "Other",
    rib_reason_other: "Sports injury",
    rib_right: [4, 7],
    rib_left: [5],
    rib_injuries: ["Pneumothorax"],
    rib_injury_other: "Additional finding",
  });

  await page.getByRole("link", { name: "Edit Patient" }).click();

  await expect(
    right.getByRole("button", {
      name: "4",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");

  await right
    .getByRole("button", {
      name: "4",
      exact: true,
    })
    .click();

  await page
    .getByRole("button", {
      name: "Save changes",
    })
    .click();

  await expect(
    page.getByRole("heading", {
      name: /^Rib fracture details$/i,
    }),
  ).toBeVisible();

  expect(state.patients.at(-1)).toMatchObject({
    rib_right: [7],
    rib_left: [5],
  });
});

// ============================================================
// PATIENT GROUPING
// ============================================================

test("patient ward groups are collapsed by default and can be expanded", async ({
  page,
}) => {
  await start(page);
  await login(page);

  const groups = page.locator(".patient-group-header");

  await expect(groups).toHaveCount(2);

  await expect(
    page.getByRole("button", {
      name: "Ward",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");

  await expect(
    page.locator('.patient-group-header[aria-expanded="true"]'),
  ).toHaveCount(0);

  await expect(page.locator(".pcard")).toHaveCount(0);

  await expandPatientGroups(page);

  await expect(page.locator(".pcard")).toHaveCount(2);

  await expect(
    page.locator('.patient-group-header[aria-expanded="true"]'),
  ).toHaveCount(2);

  await collapsePatientGroups(page);

  await expect(page.locator(".pcard")).toHaveCount(0);

  await expect(
    page.locator('.patient-group-header[aria-expanded="true"]'),
  ).toHaveCount(0);
});

test("patient ward groups can be expanded independently", async ({ page }) => {
  await start(page);
  await login(page);

  const groups = page.locator(".patient-group-header");

  await expect(groups).toHaveCount(2);

  const first = groups.nth(0);
  const second = groups.nth(1);

  await first.click();

  await expect(first).toHaveAttribute("aria-expanded", "true");

  await expect(second).toHaveAttribute("aria-expanded", "false");

  await second.click();

  await expect(first).toHaveAttribute("aria-expanded", "true");

  await expect(second).toHaveAttribute("aria-expanded", "true");

  await first.click();

  await expect(first).toHaveAttribute("aria-expanded", "false");

  await expect(second).toHaveAttribute("aria-expanded", "true");
});

test("patients can be grouped by ward, category or none", async ({ page }) => {
  await start(page);
  await login(page);

  const ward = page.getByRole("button", {
    name: "Ward",
    exact: true,
  });

  const category = page.getByRole("button", {
    name: "Category",
    exact: true,
  });

  const none = page.getByRole("button", {
    name: "None",
    exact: true,
  });

  await expect(ward).toHaveAttribute("aria-pressed", "true");

  await category.click();

  await expect(category).toHaveAttribute("aria-pressed", "true");

  await expect(page.locator(".patient-group-header").first()).toBeVisible();

  await expandPatientGroups(page);

  await expect(page.locator(".pcard")).toHaveCount(2);

  await none.click();

  await expect(none).toHaveAttribute("aria-pressed", "true");

  await expect(page.locator(".patient-group-header")).toHaveCount(0);

  await expect(page.locator(".pcard")).toHaveCount(2);

  await ward.click();

  await expect(ward).toHaveAttribute("aria-pressed", "true");

  await expect(page.locator(".pcard")).toHaveCount(0);
});

test("patient search expands matching groups and restores collapsed state when cleared", async ({
  page,
}) => {
  await start(page);
  await login(page);

  const search = page.getByPlaceholder("Search name or BHT");

  await expect(page.locator(".patient-group-header").first()).toBeVisible();

  await expect(page.locator(".pcard")).toHaveCount(0);

  // Collapse All must not prevent a later search
  // from expanding the matching group.
  await collapsePatientGroups(page);

  await search.fill("0001");

  await expect(
    page.getByText("Demo Patient One", {
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByText("Demo Patient Two", {
      exact: true,
    }),
  ).toHaveCount(0);

  await expect(
    page.locator('.patient-group-header[aria-expanded="true"]'),
  ).toHaveCount(1);

  await search.fill("");

  await expect(page.locator(".patient-group-header")).toHaveCount(2);

  await expect(page.locator(".pcard")).toHaveCount(0);

  // Verify that an existing expanded state is preserved.
  await expandPatientGroups(page);

  await expect(page.locator(".pcard")).toHaveCount(2);

  await search.fill("0001");

  await expect(page.locator(".pcard")).toHaveCount(1);

  await collapsePatientGroups(page);

  await expect(page.locator(".pcard")).toHaveCount(0);

  await search.fill("");

  await expect(page.locator(".pcard")).toHaveCount(2);
});

test("patient grouping preference is remembered after reload", async ({
  page,
}) => {
  await start(page);
  await login(page);

  const category = page.getByRole("button", {
    name: "Category",
    exact: true,
  });

  await category.click();

  await expect(category).toHaveAttribute("aria-pressed", "true");

  await page.reload();

  await expect(category).toHaveAttribute("aria-pressed", "true");

  const none = page.getByRole("button", {
    name: "None",
    exact: true,
  });

  await none.click();

  await page.reload();

  await expect(none).toHaveAttribute("aria-pressed", "true");

  await expect(page.locator(".pcard")).toHaveCount(2);

  const ward = page.getByRole("button", {
    name: "Ward",
    exact: true,
  });

  await ward.click();

  await page.reload();

  await expect(ward).toHaveAttribute("aria-pressed", "true");

  await expect(page.locator(".patient-group-header")).toHaveCount(2);

  await expect(page.locator(".pcard")).toHaveCount(0);
});

test("collapsed patient groups display clinical alert indicators", async ({
  page,
}) => {
  const fixture = freshState();

  // Ensure the alert was created by another user
  // and requires acknowledgement by the logged-in user.
  await start(page, {
    alerts: fixture.alerts.map((alert) =>
      alert.patient_id === P1
        ? {
            ...alert,
            created_by: NURSE2,
            resolved_at: null,
            resolved_by: null,
            patient_alert_acks: [],
          }
        : alert,
    ),
  });

  await login(page);

  const group = page.locator(".patient-group").filter({
    has: page.locator(".patient-group-title", {
      hasText: /^7A$/,
    }),
  });

  await expect(group).toHaveCount(1);

  const header = group.locator(".patient-group-header");

  // Verify that the group is initially collapsed.
  await expect(header).toHaveAttribute("aria-expanded", "false");

  // Both clinical indicators must remain visible.
  await expect(group.locator(".patient-group-urgent")).toHaveText("1 Urgent");

  await expect(group.locator(".patient-group-new-alert")).toHaveText(
    "1 New Alert",
  );

  // Patient cards should not be rendered while collapsed.
  await expect(group.locator(".pcard")).toHaveCount(0);

  // Expand the ward.
  await header.click();

  await expect(header).toHaveAttribute("aria-expanded", "true");

  await expect(
    group.getByText("Demo Patient One", {
      exact: true,
    }),
  ).toBeVisible();

  // Verify the individual patient indicators.
  await expect(
    group.locator(".pcard").getByText(/^Urgent review$/i),
  ).toBeVisible();

  await expect(group.locator(".pcard").getByText(/^New alert$/i)).toBeVisible();

  // Collapse the ward again.
  await header.click();

  await expect(header).toHaveAttribute("aria-expanded", "false");

  await expect(group.locator(".pcard")).toHaveCount(0);

  // Clinical indicators must still be visible.
  await expect(group.locator(".patient-group-urgent")).toHaveText("1 Urgent");

  await expect(group.locator(".patient-group-new-alert")).toHaveText(
    "1 New Alert",
  );
});

test("patient groups display neutral indicators when clinical counts are zero", async ({
  page,
}) => {
  const fixture = freshState();

  await start(page, {
    rounds: fixture.rounds.map((round) => ({
      ...round,
      tags: round.tags.filter((tag: string) => tag !== "Urgent review"),
    })),
    alerts: [],
  });

  await login(page);

  const groups = page.locator(".patient-group");

  await expect(groups).toHaveCount(2);

  for (const group of await groups.all()) {
    const urgent = group.locator(".patient-group-urgent");

    const alerts = group.locator(".patient-group-new-alert");

    await expect(urgent).toBeVisible();
    await expect(urgent).toHaveText("0 Urgent");
    await expect(urgent).toHaveClass(/\bis-zero\b/);

    await expect(alerts).toBeVisible();
    await expect(alerts).toHaveText("0 New Alerts");
    await expect(alerts).toHaveClass(/\bis-zero\b/);

    await expect(group.locator(".patient-group-header")).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await expect(group.locator(".pcard")).toHaveCount(0);
  }
});

// Authentication upgrade: mocked UI behavior only. SQL tests cover real database policy.
test("recovery request has the same confirmation for any email", async ({
  page,
}) => {
  await start(page);
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("unknown@example.com");
  await page.getByRole("button", { name: "Send password link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If this account can receive a link",
  );
  expect(
    state.requests.some((r) => r.path === "/functions/v1/invite-user"),
  ).toBe(true);
});
test("recovery for another account never replaces the logged-in account", async ({
  page,
}) => {
  await start(page);
  await login(page);
  await page.goto("/set-password#token_hash=valid-recovery&type=recovery");
  await page.getByRole("button", { name: "Verify secure link" }).click();
  await expect(
    page.getByText("pending@example.com", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("New password", { exact: true })
    .fill("a-new-target-password");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("a-new-target-password");
  await page.getByRole("button", { name: "Show new password" }).click();
  await expect(page.locator("#sp-pw")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(
    page.getByRole("heading", { name: "Password saved" }),
  ).toBeVisible();
  expect(state.password).toBe("correct-horse");
  expect(state.recoveryPassword).toBe("a-new-target-password");
  await page.goto("/profile");
  await expect(page.getByText("nurse@example.com · Role: nurse")).toBeVisible();
});
test("malformed password links do not fall back to the active session", async ({
  page,
}) => {
  await start(page);
  await login(page);
  await page.goto(
    "/set-password#access_token=old&refresh_token=old&type=recovery",
  );
  await expect(page.getByRole("alert")).toContainText("invalid, expired");
  await expect(page.getByLabel("New password", { exact: true })).toHaveCount(0);
  expect(state.password).toBe("correct-horse");
});
test("revoked session cannot reload protected pages", async ({ page }) => {
  await start(page);
  await login(page);
  state.sessionAllowed = false;
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Demo Patient One")).toHaveCount(0);
});
test("suspended account sees a status screen", async ({ page }) => {
  await start(page, { active: false });
  state.profiles[0].account_status = "suspended";
  await login(page, false);
  await expect(
    page.getByRole("heading", { name: "Account suspended" }),
  ).toBeVisible();
});

for (const type of ["invite", "recovery"] as const) {
  test(`default ${type} email link changes only the verified target`, async ({
    page,
  }) => {
    await start(page);
    await login(page);
    await page.goto(
      `/set-password#access_token=${jwt(
        NURSE2,
        "otp",
      )}&refresh_token=unused-test-token&type=${type}`,
    );
    await page.getByRole("button", { name: "Verify secure link" }).click();
    await expect(
      page.getByText("pending@example.com", { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("New password", { exact: true })
      .fill("a-new-target-password");
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill("a-new-target-password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(
      page.getByRole("heading", { name: "Password saved" }),
    ).toBeVisible();
    expect(state.password).toBe("correct-horse");
    expect(state.recoveryPassword).toBe("a-new-target-password");
    await page.goto("/profile");
    await expect(
      page.getByText("nurse@example.com · Role: nurse"),
    ).toBeVisible();
  });
}
test("a password session cannot be relabelled as a recovery link", async ({
  page,
}) => {
  await start(page);
  await login(page);
  await page.goto(
    `/set-password#access_token=${jwt(
      ME,
      "password",
    )}&refresh_token=unused-test-token&type=recovery`,
  );
  await page.getByRole("button", { name: "Verify secure link" }).click();
  await expect(page.getByRole("alert")).toContainText("invalid, expired");
  await expect(page.getByLabel("New password", { exact: true })).toHaveCount(0);
  expect(
    state.requests.some(
      (r) => r.path === "/auth/v1/user" && r.method === "PUT",
    ),
  ).toBe(false);
});

test("shift roster supports multiple staff, external names and personal calendar", async ({
  page,
}) => {
  const fixed = new Date();
  fixed.setHours(10, 0, 0, 0);
  await page.clock.setFixedTime(fixed);
  await start(page);
  // A second approved staff member, not the pending account used in auth tests.
  state.profiles.push({
    id: "33333333-3333-4333-8333-333333333333",
    full_name: "Nurse Roster",
    role: "nurse",
    active: true,
    account_status: "approved",
    activated_at: new Date().toISOString(),
  });
  await login(page);
  await page.getByRole("link", { name: "Shifts", exact: true }).click();
  await page.getByRole("button", { name: "Assign Staff", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Assign Staff" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Dr\. Test User/).check();
  await dialog.getByLabel("Search Staff").fill("Nurse Roster");
  await dialog.getByLabel(/Nurse Roster/).check();
  await dialog.getByLabel("External staff name").fill("Dr. Visiting");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await dialog.getByLabel("Shift note").fill("Covering roster");
  await dialog.getByRole("button", { name: "Save Assignment" }).click();
  await expect(dialog).toHaveCount(0);
  const day = page
    .locator(".shift-card")
    .filter({ has: page.getByRole("heading", { name: "Day", exact: true }) });
  await expect(day.getByText("3 assigned", { exact: true })).toBeVisible();
  await expect(day.getByText("Dr. Visiting", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Month", exact: true }).click();
  await expect(page.locator(".shift-calendar-grid.month")).toBeVisible();
  await page.getByRole("button", { name: "My Shifts", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "View Roster", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "View Roster", exact: true }).click();

  await expect(day.getByText("Nurse Roster", { exact: true })).toBeVisible();
});

test("shift reminders save in-app preferences and do not claim native scheduling in browser", async ({
  page,
}) => {
  await start(page);
  await login(page);
  await page.getByRole("link", { name: "Shifts", exact: true }).click();
  await page.getByRole("button", { name: "Reminders", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Shift reminders" });
  await dialog.getByLabel(/Enable personal reminders/).check();
  await expect(
    dialog.getByText(
      "Open the installed Android application to enable device reminders.",
    ),
  ).toBeVisible();
  await dialog.getByLabel("Delivery method").selectOption("app");
  await dialog.getByLabel("24 hours before", { exact: true }).check();
  await dialog.getByRole("button", { name: "Save preferences" }).click();
  await page.getByRole("button", { name: "Reminders", exact: true }).click();
  await expect(dialog.getByLabel("Delivery method")).toHaveValue("app");
  await expect(
    dialog.getByLabel("24 hours before", { exact: true }),
  ).toBeChecked();
});

test("administrator can create and archive a custom overnight shift template", async ({
  page,
}) => {
  await start(page, { role: "admin" });
  await login(page);
  await page.getByRole("link", { name: "Shifts", exact: true }).click();
  await page
    .getByRole("button", { name: "Shift Templates", exact: true })
    .click();
  await page.getByRole("button", { name: "New Template" }).click();
  const dialog = page.getByRole("dialog", { name: "New shift template" });
  await dialog.getByLabel("Shift name").fill("Overnight cover");
  await dialog.getByLabel("Start time").fill("21:00");
  await dialog.getByLabel("End time").fill("05:00");
  await dialog.getByRole("button", { name: "Save template" }).click();
  await expect(
    page.getByText("Overnight cover", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Actions for Overnight cover" })
    .click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(page.getByText("Overnight cover", { exact: true })).toHaveCount(
    0,
  );
  await page.getByLabel("Show archived templates").check();
  await expect(
    page.getByText("Overnight cover", { exact: true }),
  ).toBeVisible();
});
