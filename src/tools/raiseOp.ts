// Raise / Sink: faces picked on a body moved out from it by a distance, square to them everywhere (or in) - a patch
// 3D Sketch cut out of the faces, over edges and round curves, made one piece with the body.

import type { FaceRef, RaiseFeature } from "../doc/types";
import type { PanelItem } from "../ui/ui";
import { FeatureOp } from "./featureOp";
import { facesSlot } from "./slots";
import type { AppContext } from "./tool";
import { startSize } from "../geom";

export class RaiseOp extends FeatureOp<RaiseFeature> {
  readonly id = "raise";

  constructor(app: AppContext, faces: FaceRef[], existing?: RaiseFeature) {
    // (How far to start with: by the size of what is picked - a millimetre for a patch a few centimetres across.)
    const area = faces.reduce((s, f) => s + f.area, 0);
    const start = existing ? 1 : startSize(Math.sqrt(area || 100), 0.1, 1);
    super(app, { ...app.store.newIdentity("raise"), type: "raise", body: faces[0]?.body ?? "", faces, distance: start }, existing);
    if (!existing) this.startValue = { path: "distance", value: start, left: 6 };
    this.slots = [
      facesSlot(app, "Faces", () => this.feature.faces, (f) => {
        // (Faces of one body: a tap on another body's face starts the list there.)
        const body = f[f.length - 1]?.body ?? "";
        this.feature.faces = f.filter((r) => r.body === body);
        this.feature.body = body;
      }),
    ];
    this.active = 0;
  }

  protected hint(): string {
    if (!this.feature.faces.length) return "Tap the faces to raise (a patch cut out by a 3D Sketch, or any faces of one body).";
    return this.feature.distance > 0 ? "Raised from the body, square to the faces everywhere - over edges and round curves, one piece with it." : "Sunk into the body, square to the faces everywhere.";
  }

  protected items(): PanelItem[] {
    const f = this.feature;
    return [
      { type: "number", label: "Distance", value: Math.abs(f.distance), kind: "length", min: 0.01, onInput: (v) => ((f.distance = Math.sign(f.distance || 1) * Math.max(0.01, Math.abs(v))), this.update()) },
      { type: "toggle", label: "Sink in", value: f.distance < 0, onChange: (v) => ((f.distance = (v ? -1 : 1) * Math.abs(f.distance)), this.render(), this.update()) },
    ];
  }
}
