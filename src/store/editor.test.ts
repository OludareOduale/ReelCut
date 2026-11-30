import { beforeEach, describe, expect, it } from "vitest";
import { appendMedia, createProject } from "@/core/project";
import { makeAsset } from "@/core/test-utils/fixtures";
import { createHistory } from "@/core/history";
import { useEditor } from "./editor";

function reset() {
  let p = appendMedia(createProject(), makeAsset("a1", { durationSec: 10 }), "c1");
  p = appendMedia(p, makeAsset("a2", { durationSec: 5 }), "c2");
  useEditor.setState({ history: createHistory(p), selection: null, playheadSec: 0, seekVersion: 0 });
}

describe("editor store", () => {
  beforeEach(reset);

  it("splits at the playhead as one undoable step", () => {
    useEditor.getState().seek(4);
    expect(useEditor.getState().splitAtPlayhead()).toBe(true);
    expect(useEditor.getState().history.present.clips.map((c) => c.outSec - c.inSec)).toEqual([4, 6, 5]);
    useEditor.getState().undo();
    expect(useEditor.getState().history.present.clips).toHaveLength(2);
  });

  it("does not split on a clip boundary", () => {
    useEditor.getState().seek(10);
    expect(useEditor.getState().splitAtPlayhead()).toBe(false);
  });

  it("deletes the selected clip and clamps the playhead", () => {
    useEditor.getState().seek(14);
    useEditor.getState().select({ kind: "clip", id: "c1" });
    expect(useEditor.getState().deleteSelection()).toBe(true);
    const s = useEditor.getState();
    expect(s.history.present.clips.map((c) => c.id)).toEqual(["c2"]);
    expect(s.selection).toBeNull();
    expect(s.playheadSec).toBe(5);
  });

  it("does nothing without a selection", () => {
    expect(useEditor.getState().deleteSelection()).toBe(false);
  });

  it("clears an invalid selection and clamps the playhead after undo", () => {
    useEditor.getState().seek(4);
    useEditor.getState().splitAtPlayhead();
    const newId = useEditor.getState().history.present.clips[1].id;
    useEditor.getState().select({ kind: "clip", id: newId });
    useEditor.getState().undo();
    expect(useEditor.getState().selection).toBeNull();

    // Undo of an append shortens the timeline below the playhead.
    useEditor.getState().edit((p) => appendMedia(p, makeAsset("a3", { durationSec: 20 }), "c3"));
    useEditor.getState().seek(30);
    useEditor.getState().undo();
    expect(useEditor.getState().playheadSec).toBe(15);
  });

  it("coalesces edits with the same key", () => {
    const { edit, endEdit } = useEditor.getState();
    edit((p) => ({ ...p, name: "a" }), "k");
    edit((p) => ({ ...p, name: "b" }), "k");
    endEdit();
    useEditor.getState().undo();
    expect(useEditor.getState().history.present.name).toBe("Untitled project");
  });
});

describe("text overlays in the store", () => {
  beforeEach(reset);

  it("adds text at the playhead, selects it and deletes it", () => {
    useEditor.getState().seek(13);
    const id = useEditor.getState().addTextAtPlayhead();
    const s = useEditor.getState();
    expect(s.history.present.overlays).toHaveLength(1);
    expect(s.history.present.overlays[0]).toMatchObject({ id, startSec: 13, endSec: 15 });
    expect(s.selection).toEqual({ kind: "overlay", id });
    expect(useEditor.getState().deleteSelection()).toBe(true);
    expect(useEditor.getState().history.present.overlays).toHaveLength(0);
  });

  it("does not add text to an empty timeline", () => {
    useEditor.setState({ history: createHistory(createProject()) });
    expect(useEditor.getState().addTextAtPlayhead()).toBeNull();
  });
});

describe("dirty tracking", () => {
  beforeEach(reset);

  it("is clean after load, dirty after an edit and clean again after undo", () => {
    const p = createProject("Sermon");
    useEditor.getState().loadProject(p, "/x/Sermon.reelcut", true);
    const dirty = () => useEditor.getState().history.present !== useEditor.getState().savedProject;
    expect(dirty()).toBe(false);
    useEditor.getState().edit((pr) => ({ ...pr, fps: 60 }));
    expect(dirty()).toBe(true);
    useEditor.getState().undo();
    expect(dirty()).toBe(false);
  });

  it("markSaved replaces the present without an undo step", () => {
    useEditor.getState().edit((pr) => ({ ...pr, fps: 60 }));
    const pastLen = useEditor.getState().history.past.length;
    const renamed = { ...useEditor.getState().history.present, name: "Saved" };
    useEditor.getState().markSaved("/x/Saved.reelcut", renamed);
    const s = useEditor.getState();
    expect(s.history.present).toBe(renamed);
    expect(s.history.past).toHaveLength(pastLen);
    expect(s.projectPath).toBe("/x/Saved.reelcut");
    expect(s.savedProject).toBe(renamed);
  });

  it("a recovered (unclean) load starts dirty", () => {
    useEditor.getState().loadProject(createProject(), null, false);
    expect(useEditor.getState().history.present !== useEditor.getState().savedProject).toBe(true);
  });
});
