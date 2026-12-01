import type { Patient } from "../../domain/clinical/models";
import { ribReason, ribDistribution } from "../../domain/clinical/category";
import "./rib-fracture.css";
export function RibFractureSummary({ patient: p }: { patient: Patient }) {
  const injuries = [...(p.rib_injuries ?? []), ...(p.rib_injury_other ? [p.rib_injury_other] : [])];
  const tags = (values: (string | number)[]) => values.length ? <span className="chips">{values.map((v,i) => <span className="rib-tag" key={i}>{v}</span>)}</span> : "Not recorded";
  return <section aria-labelledby="rib-summary-heading">
    <h2 className="section-title" id="rib-summary-heading">Rib fracture details</h2>
    <div className="card rib-summary"><dl className="info-grid">
      <div><dt>Reason</dt><dd>{ribReason(p) || "Not recorded"}</dd></div>
      <div><dt>Fracture distribution</dt><dd>{ribDistribution(p)}</dd></div>
      <div><dt>Right ribs</dt><dd>{tags(p.rib_right ?? [])}</dd></div>
      <div><dt>Left ribs</dt><dd>{tags(p.rib_left ?? [])}</dd></div>
      <div className="rib-injuries"><dt>Associated thoracic injuries</dt><dd>{tags(injuries)}</dd></div>
    </dl></div>
  </section>;
}
