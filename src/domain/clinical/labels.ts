const DISPLAY_LABELS: Readonly<Record<string, string>> = {
  "Nerve catheter": "Nerve Catheter",
  "Rib fracture": "Rib Fracture",
  "Difficult airway": "Difficult Airway",
  "Medical issue": "Medical Issue",
  "Lung contusion": "Lung Contusion",
  "Flail chest": "Flail Chest",
};

export function displayLabel(value: string): string {
  return DISPLAY_LABELS[value] ?? value;
}
