import type { Patient } from "../../domain/clinical/models";
import { ribReason, ribDistribution } from "../../domain/clinical/category";
import "./rib-fracture.css";
import { displayLabel } from "../../domain/clinical/labels";

export function RibFractureSummary({ patient: p }: { patient: Patient }) {
  const injuries = [
    ...(p.rib_injuries ?? []).map(displayLabel),
    ...(p.rib_injury_other ? [p.rib_injury_other] : []),
  ];

  const tags = (values: (string | number)[]) =>
    values.length ? (
      <span className="chips">
        {values.map((v, i) => (
          <span className="rib-tag" key={i}>
            {v}
          </span>
        ))}
      </span>
    ) : (
      "Not recorded"
    );

  return (
    <section aria-labelledby="rib-summary-heading">
      <h2 className="section-title" id="rib-summary-heading">
        Rib Fracture Details
      </h2>

      <div className="card rib-summary">
        <dl className="info-grid">
          <div>
            <dt>Reason</dt>
            <dd>{ribReason(p) || "Not recorded"}</dd>
          </div>

          <div>
            <dt>Fracture Distribution</dt>
            <dd>{ribDistribution(p)}</dd>
          </div>

          <div>
            <dt>Right Ribs</dt>
            <dd>{tags(p.rib_right ?? [])}</dd>
          </div>

          <div>
            <dt>Left Ribs</dt>
            <dd>{tags(p.rib_left ?? [])}</dd>
          </div>

          <div className="rib-injuries">
            <dt>Associated Thoracic Injuries</dt>
            <dd>{tags(injuries)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
