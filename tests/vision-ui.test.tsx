// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Scanner } from "../src/vision";
import { Review, CompareReview } from "../src/vision/Review";
import type { Extraction, Observation } from "../src/vision/protocol";
import { webCamera } from "../src/vision/media";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const photos = [
  { id: "fixture", kind: "front", src: "data:image/jpeg;base64,AAAA" },
];
describe("simulated camera workflow", () => {
  it("recovers from denied camera access", async () => {
    vi.spyOn(webCamera, "open").mockRejectedValue(
      new DOMException("denied", "NotAllowedError"),
    );
    const done = vi.fn();
    render(
      <Scanner mode="camera" lang="en" onReview={done} onClose={vi.fn()} />,
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Camera blocked",
    );
    expect(screen.getByRole("button", { name: "Choose a photo" })).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });
  it("requires consent before analysis but supports local-only photos", () => {
    const done = vi.fn(),
      network = vi.spyOn(globalThis, "fetch");
    render(
      <Scanner
        mode="upload"
        lang="en"
        photos={photos}
        onReview={done}
        onClose={vi.fn()}
      />,
    );
    const submit = screen.getByRole("button", {
      name: "Read text with AI",
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(submit.disabled).toBe(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Use photos and enter by hand" }),
    );
    expect(done).toHaveBeenCalledWith([{ photos }]);
    expect(network).not.toHaveBeenCalled();
  });
  it("prevents ambiguous prescriptions from advancing before manual review", () => {
    const done = vi.fn();
    const extraction: Extraction = {
      relevant: true,
      doctor: "Example",
      date: null,
      items: [{ fields: [], unreadable: ["medicineName"], conflicts: [] }],
    };
    render(
      <Review
        rx
        lang="en"
        extraction={extraction}
        photos={[{ ...photos[0], kind: "prescription" }]}
        onReview={done}
      >
        {null}
      </Review>,
    );
    const include = screen.getByRole("checkbox", {
      name: /I checked this entry/,
    }) as HTMLInputElement;
    expect(include.disabled).toBe(true);
    for (const field of [
      "Medicine Name",
      "Strength",
      "Written Dosage",
      "Written Frequency",
    ]) {
      fireEvent.change(screen.getByLabelText(field), {
        target: { value: "fictional" },
      });
    }
    expect(include.disabled).toBe(false);
    fireEvent.click(include);
    fireEvent.click(
      screen.getByRole("button", { name: /Review dose and timing/ }),
    );
    const record = done.mock.calls[0][0][0];
    expect(record.photos).toEqual([]);
    expect(record.schedules).toBeUndefined();
    expect(record.details.doctor).toBeUndefined();
  });
  it("does not offer visual confirmation on a strength warning", () => {
    const done = vi.fn();
    const observations = {
      reference: { name: "Fixture", strength: "5mg" },
      observed: { name: "Fixture", strength: "50mg" },
    } as Observation;
    render(
      <CompareReview
        lang="en"
        result="strength"
        observations={observations}
        onResult={done}
      >
        {null}
      </CompareReview>,
    );
    expect(screen.queryByText(/I checked the label/)).toBeNull();
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Return without confirming" }),
    );
    expect(done).toHaveBeenCalledWith("strength");
  });
});
