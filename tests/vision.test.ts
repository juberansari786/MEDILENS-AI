import { describe, it, expect } from "vitest";
import {
  classify,
  reviewItem,
  draft,
  requestSchema,
  type Observation,
  type Item,
} from "../src/vision/protocol";
import { assess, strongColorChange } from "../src/vision/quality";
import { webCamera } from "../src/vision/media";
import vision from "../api/vision";
import type { IncomingMessage, ServerResponse } from "node:http";

const medicine = { name: "FictionalTest", strength: "5 mg", form: "Tablet" };
const packet = {
  ...medicine,
  imprint: "T-7",
  printedText: "FictionalTest 5 mg Tablet",
};
const clear: Observation = {
  reference: { ...packet },
  observed: { ...packet },
  relevant: true,
  clear: true,
  conflicting: false,
  packaging: "similar",
  shape: "similar",
  color: "similar",
  capsuleColors: "absent",
  marking: "similar",
  scoreLine: "absent",
  surface: "similar",
};
describe("comparison rules with synthetic observations (no live provider)", () => {
  const check = (change: Partial<Observation>) =>
    classify({ ...clear, ...change }, medicine, true, true);
  it("requires legible packaging and matching saved fields", () => {
    expect(check({})).toBe("consistent");
    expect(classify(clear, medicine, false)).toBe("uncertain");
    expect(check({ observed: { ...packet, printedText: null } })).toBe(
      "uncertain",
    );
    expect(check({ observed: { ...packet, form: null } })).toBe("uncertain");
    expect(check({ reference: { ...packet, name: null } })).toBe("uncertain");
    expect(check({ packaging: "absent" })).toBe("uncertain");
    expect(check({ relevant: false })).toBe("uncertain");
    expect(check({ clear: false })).toBe("poor");
  });
  it("detects mismatches without guessing equivalent forms or units", () => {
    expect(check({ observed: { ...packet, name: "OtherTest" } })).toBe(
      "mismatch",
    );
    expect(check({ observed: { ...packet, strength: "50 mg" } })).toBe(
      "strength",
    );
    expect(check({ observed: { ...packet, strength: "5 mcg" } })).toBe(
      "strength",
    );
    expect(check({ observed: { ...packet, form: "Liquid" } })).toBe("mismatch");
    expect(check({ conflicting: true })).toBe("mismatch");
    expect(check({ scoreLine: "different" })).toBe("mismatch");
    expect(check({ observed: { ...packet, imprint: "T-8" } })).toBe("mismatch");
    expect(check({ observed: { ...packet, imprint: null } })).toBe("uncertain");
    expect(check({ marking: "unreadable" })).toBe("uncertain");
    expect(classify(clear, medicine, true, true, true)).toBe("uncertain");
  });
  it.each(["15mg", "0.5mg", "5mg/mL", "5 mg / mL", "5 mg + 10 mg"])(
    "a fragment of %s is not enough evidence",
    (strength) => {
      expect(
        check({
          observed: {
            ...packet,
            printedText: "FictionalTest " + strength + " Tablet",
          },
        }),
      ).toBe("uncertain");
    },
  );
  it("allows unmarked pills only when both labels provide clear evidence", () => {
    const noMark = { ...packet, imprint: null };
    expect(
      check({ reference: noMark, observed: noMark, marking: "absent" }),
    ).toBe("consistent");
    expect(
      check({
        reference: noMark,
        observed: { ...noMark, printedText: null },
        marking: "absent",
      }),
    ).toBe("uncertain");
  });
});
describe("addressing risky OCR output before the user edits it", () => {
  const field: Item["fields"][number] = {
    field: "brandName",
    value: "FictionalTest",
    evidence: "FictionalTest",
    photo: 1,
  };
  it("avoids filling missing, duplicated and conflicting fields", () => {
    const item = reviewItem(
      {
        fields: [
          field,
          field,
          { ...field, field: "expiryDate", photo: 3 },
          { ...field, field: "dosageForm", evidence: null },
          { ...field, field: "strength" },
        ],
        unreadable: [],
        conflicts: ["strength"],
      },
      false,
      2,
    );
    expect(item.values.brandName).toBeNull();
    expect(item.values.expiryDate).toBeNull();
    expect(item.values.dosageForm).toBeNull();
    expect(item.values.strength).toBeNull();
    expect(item.conflicts).toContain("brandName");
    expect(item.requiresHumanReview).toBe(true);
  });
  it("keeps only manually reviewed prescription entries and never schedules from shorthand", () => {
    const item = reviewItem(
      {
        fields: [
          { ...field, field: "medicineName" },
          { ...field, field: "writtenFrequency", value: "unknown" },
        ],
        unreadable: ["writtenFrequency"],
        conflicts: [],
      },
      true,
      1,
    );
    const output = draft(
      item,
      { medicineName: "Edited" },
      [{ id: "x", kind: "prescription", src: "private" }],
      true,
    );
    expect(output.photos).toEqual([]);
    expect(output.name).toBe("Edited");
    expect(output.details?.writtenFrequency).toBeUndefined();
    expect(output.schedules).toBeUndefined();
    expect(output.quantity).toBeUndefined();
  });
  it("keeps partial dates as label text without inferring an expiry day", () => {
    const item = reviewItem(
      { fields: [field], unreadable: [], conflicts: [] },
      false,
      1,
    );
    for (const expiryDate of ["11/27", "2027-11", "2027-02-29"])
      expect(draft(item, { expiryDate }, [], false).expiry).toBeUndefined();
    expect(draft(item, { expiryDate: "2028-02-29" }, [], false).expiry).toBe(
      "2028-02-29",
    );
  });
});
describe("image quality and privacy checks", () => {
  const flat = (n: number) => ({
    width: 200,
    height: 200,
    data: new Uint8Array(200 * 200 * 4).fill(n),
  });
  it("rejects low resolution, dim, featureless and blown-out frames", () => {
    expect(assess({ ...flat(100), width: 60 }).quality).toBe("small");
    expect(assess(flat(0)).quality).toBe("dark");
    expect(assess(flat(130)).quality).toBe("blur");
    expect(assess(flat(255)).quality).toBe("glare");
    const patterned = flat(80);
    for (let i = 0; i < patterned.data.length; i += 8) patterned.data[i] = 240;
    expect(assess(patterned).quality).toBe("clear");
    expect(strongColorChange(flat(100), flat(170))).toBe(false);
    const red = flat(0);
    for (let i = 0; i < red.data.length; i += 4) red.data[i] = 255;
    expect(strongColorChange(flat(100), red)).toBe(true);
  });
  it("rejects consent bypass, unexpected images, URL references and undeclared fields", () => {
    const pack = { kind: "front", src: "data:image/jpeg;base64,aaaaaaaaaaaa" };
    const base = {
      action: "label",
      images: [pack],
      references: [],
      consent: true,
      review: false,
    };
    expect(requestSchema.safeParse(base).success).toBe(true);
    for (const change of [
      { consent: false },
      { action: "prescription" },
      { action: "compare" },
      { images: [{ ...pack, src: "https://example.com/photo.jpg" }] },
      { instructions: "custom" },
      { references: [pack] },
    ])
      expect(requestSchema.safeParse({ ...base, ...change }).success).toBe(
        false,
      );
  });
  it("releases camera tracks", () => {
    let n = 0;
    const track = { stop: () => n++ };
    webCamera.release({
      getTracks: () => [track, track],
    } as unknown as MediaStream);
    expect(n).toBe(2);
  });
  it("denies unauthenticated analysis before image decoding or model invocation", async () => {
    const req = {
      method: "POST",
      headers: { "content-type": "application/json" },
    } as IncomingMessage;
    const res = { setHeader() {}, end() {} } as unknown as ServerResponse;
    await vision(req, res);
    expect(res.statusCode).toBe(401);
  });
});
