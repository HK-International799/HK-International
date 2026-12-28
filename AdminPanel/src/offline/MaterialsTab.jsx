import { useCallback, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, FileText, Link2, Pencil, Plus, Trash2, Video } from "lucide-react";
import { Badge, Button, EmptyState, Input, Modal, Select } from "../components/ui";
import {
  createMaterial,
  deleteMaterial,
  listMaterials,
  reorderMaterials,
  updateMaterial,
  uploadPdf,
} from "./offlineService";
import { LoadError, Loading, Notice, Toggle, formatDay, useLoad, useNotice } from "./shared";

const ICONS = { pdf: FileText, video: Video, link: Link2 };
const TYPE_OPTIONS = [
  { value: "pdf", label: "PDF" },
  { value: "video", label: "Video link" },
  { value: "link", label: "Other link" },
];
const EMPTY = { title: "", type: "pdf", dayId: "", url: "", visible: true };

function MaterialModal({ programme, material, pdfMaxMb, busy, notice, onSave, onClose }) {
  const [form, setForm] = useState(
    material ? { ...EMPTY, ...material, dayId: material.dayId || "" } : EMPTY,
  );
  const [file, setFile] = useState(null);
  const [pdfSource, setPdfSource] = useState("upload");
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const isUpload = !material && form.type === "pdf" && pdfSource === "upload";

  return (
    <Modal open onClose={onClose} title={material ? "Edit material" : "Add material"} size="sm">
      <Notice notice={notice} />
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(form, isUpload ? file : null);
        }}
      >
        <Input label="Title *" required maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        {!material && (
          <Select label="Type" options={TYPE_OPTIONS} value={form.type} onChange={(e) => set({ type: e.target.value })} />
        )}
        <Select
          label="Training day"
          value={form.dayId}
          onChange={(e) => set({ dayId: e.target.value })}
          options={[
            { value: "", label: "Whole programme" },
            ...programme.days.map((d, i) => ({ value: d._id, label: `Day ${i + 1}: ${formatDay(d)}` })),
          ]}
        />
        {!material && form.type === "pdf" && (
          <Select
            label="PDF from"
            value={pdfSource}
            onChange={(e) => setPdfSource(e.target.value)}
            options={[
              { value: "upload", label: "This computer" },
              { value: "link", label: "A web link" },
            ]}
          />
        )}
        {isUpload ? (
          <Input
            label={`PDF file * (up to ${pdfMaxMb} MB)`}
            type="file"
            accept="application/pdf,.pdf"
            required
            onChange={(e) => setFile(e.target.files[0] || null)}
          />
        ) : (
          <Input
            label="Link * (http or https)"
            type="url"
            required
            maxLength={2000}
            placeholder="https://"
            value={form.url}
            onChange={(e) => set({ url: e.target.value })}
          />
        )}
        <Toggle label="Visible to learners" checked={form.visible} onChange={(visible) => set({ visible })} />
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>
            {material ? "Save" : "Add material"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function MaterialsTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(() => listMaterials(id), [id]);
  const { data, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [editing, setEditing] = useState(null); // null | "new" | material

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { materials, pdfMaxMb } = data;

  const act = (action) =>
    run(async () => {
      const message = await action();
      await Promise.all([reload(), onChanged()]);
      return message;
    });

  const handleSave = async (form, file) => {
    const ok = await act(async () => {
      const { title, dayId, visible, url, type } = form;
      if (editing !== "new") {
        await updateMaterial(id, editing._id, { title, dayId, visible, url });
        return "Material saved";
      }
      const publicId = file ? await uploadPdf(id, file) : undefined;
      await createMaterial(id, { title, dayId, visible, type, ...(publicId ? { publicId } : { url }) });
      return "Material added";
    });
    if (ok) setEditing(null);
  };

  const move = (index, step) => {
    const ids = materials.map((m) => m._id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    act(() => reorderMaterials(id, ids));
  };

  const dayLabel = (dayId) => {
    const index = programme.days.findIndex((d) => d._id === dayId);
    return index === -1 ? "Whole programme" : `Day ${index + 1}: ${formatDay(programme.days[index])}`;
  };

  return (
    <div>
      {!editing && <Notice notice={notice} />}
      {!readOnly && (
        <div className="flex justify-end mb-4">
          <Button onClick={() => setEditing("new")}>
            <Plus size={16} /> Add material
          </Button>
        </div>
      )}

      {!materials.length ? (
        <EmptyState icon={FileText} title="No materials yet" subtitle="Add PDFs, videos or links for learners to study." />
      ) : (
        <div className="bg-white border border-gray-100 rounded-2xl shadow-sm divide-y">
          {materials.map((material, index) => {
            const Icon = ICONS[material.type];
            return (
              <div key={material._id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center shrink-0">
                  <Icon size={18} className="text-indigo-600" />
                </div>
                <div className="flex-1 min-w-40">
                  <a
                    href={material.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-gray-800 hover:text-indigo-600 hover:underline break-words"
                  >
                    {material.title}
                  </a>
                  <p className="text-xs text-gray-400">{dayLabel(material.dayId)}</p>
                </div>
                {!material.visible && <Badge>Hidden</Badge>}
                {!readOnly && (
                  <div className="flex gap-1 text-gray-500">
                    <button title="Move up" disabled={busy || index === 0} onClick={() => move(index, -1)} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30">
                      <ArrowUp size={16} />
                    </button>
                    <button title="Move down" disabled={busy || index === materials.length - 1} onClick={() => move(index, 1)} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30">
                      <ArrowDown size={16} />
                    </button>
                    <button
                      title={material.visible ? "Hide from learners" : "Show to learners"}
                      onClick={() => act(() => updateMaterial(id, material._id, { visible: !material.visible }))}
                      className="p-2 rounded-lg hover:bg-gray-100"
                    >
                      {material.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                    <button title="Edit" onClick={() => setEditing(material)} className="p-2 rounded-lg hover:bg-indigo-50 text-indigo-600">
                      <Pencil size={16} />
                    </button>
                    <button
                      title="Delete"
                      onClick={() => {
                        if (!confirm(`Delete "${material.title}"?`)) return;
                        act(async () => {
                          await deleteMaterial(id, material._id);
                          return "Material deleted";
                        });
                      }}
                      className="p-2 rounded-lg hover:bg-red-50 text-red-500"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <MaterialModal
          programme={programme}
          material={editing === "new" ? null : editing}
          pdfMaxMb={pdfMaxMb}
          busy={busy}
          notice={notice}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
