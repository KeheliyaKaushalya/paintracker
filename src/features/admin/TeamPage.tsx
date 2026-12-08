import { RefreshButton } from "../../shared/components/RefreshButton";
import { Link, useSearchParams } from "react-router-dom";
import { WardsPanel, ExportsPanel, AccountTools } from "./Panels";
import { ShiftTemplatesAdmin } from "./ShiftTemplatesAdmin";
import { Segmented } from "../../shared/components/ui";
import { AccountsPanel } from "./AccountsPanel";

export function TeamPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab =
    requested === "wards" || requested === "exports" ? requested : "team";
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Team</h1>
          <p className="muted">Accounts, Wards and Exports</p>
        </div>
        <RefreshButton
          keys={
            tab === "wards"
              ? [["wards"], ["ward-counts"]]
              : tab === "exports"
              ? [["wards"], ["profiles"], ["patients"]]
              : [["accounts"], ["profiles"], ["shifts"]]
          }
        />
      </div>
      <Segmented<"team" | "wards" | "exports">
        value={tab}
        onChange={(value) => setParams({ tab: value })}
        label="Team sections"
        options={[
          { value: "team", label: "Team" },
          { value: "wards", label: "Wards" },
          { value: "exports", label: "Exports" },
        ]}
      />
      {tab === "team" && (
        <>
          <AccountsPanel />
          <AccountTools />
          <ShiftTemplatesAdmin />
          <Link className="btn btn-outline" to="/deleted">
            Deleted Patients
          </Link>
        </>
      )}
      {tab === "wards" && <WardsPanel />}
      {tab === "exports" && <ExportsPanel />}
    </div>
  );
}
