import { useCallback } from "react";
import { ExternalLink, FileText, Link2, PlayCircle } from "lucide-react";
import { listMaterials } from "./offlineService";
import { Empty, LoadError, Loading, useLoad } from "./shared";

const TYPES = {
  pdf: { icon: FileText, label: "PDF" },
  video: { icon: PlayCircle, label: "Video" },
  link: { icon: Link2, label: "Link" },
};

export default function MaterialsTab({ programme }) {
  const load = useCallback(() => listMaterials(programme._id), [programme._id]);
  const { data: materials, error, reload } = useLoad(load);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!materials) return <Loading />;
  if (!materials.length) {
    return <Empty icon={FileText} title="No materials yet" text="Your tutor has not added any materials." />;
  }

  const groups = [
    { key: "all", title: "Whole programme", items: materials.filter((m) => !m.dayId) },
    ...programme.days.map((day, index) => ({
      key: day._id,
      title: `Day ${index + 1}${day.label ? `: ${day.label}` : ""}`,
      items: materials.filter((m) => m.dayId === day._id),
    })),
  ].filter((group) => group.items.length);

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.key}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{group.title}</h2>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-100">
            {group.items.map((m) => {
              const { icon: Icon, label } = TYPES[m.type];
              return (
                <a
                  key={m._id}
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 px-4 sm:px-5 py-4 hover:bg-indigo-50/40 transition"
                >
                  <span className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Icon size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm text-slate-900 break-words">{m.title}</span>
                    <span className="block text-xs text-slate-500">{label}</span>
                  </span>
                  <ExternalLink size={16} className="text-slate-400 shrink-0" />
                </a>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
