import { useCallback, useState } from "react";
import { ClipboardList, Lock, Pencil, Plus, Trash2, Unlock } from "lucide-react";
import { Badge, Button, EmptyState } from "../components/ui";
import { deletePaper, listPapers, publishResults, savePaper, setPaperOpen } from "./offlineService";
import PaperEditor from "./PaperEditor";
import { Card, LoadError, Loading, Notice, errorText, useLoad, useNotice } from "./shared";

export default function TestsTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(() => listPapers(id), [id]);
  const { data: papers, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [editing, setEditing] = useState(null);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!papers) return <Loading />;

  const act = (action) =>
    run(async () => {
      try {
        return await action();
      } finally {
        await Promise.all([reload(), onChanged()]);
      }
    });

  if (editing) {
    return (
      <PaperEditor
        paper={editing}
        busy={busy}
        notice={notice}
        onCancel={() => setEditing(null)}
        onSave={async (paper) => {
          const ok = await act(async () => {
            await savePaper(id, paper);
            return "Test saved";
          });
          if (ok) setEditing(null);
        }}
      />
    );
  }

  const toggleOpen = (paper) => {
    if (
      !paper.isOpen &&
      paper.resultsPublished &&
      !confirm("Results of this test are published, so learners have seen the answers. Open it anyway?")
    ) {
      return;
    }
    act(async () => {
      await setPaperOpen(id, paper._id, !paper.isOpen);
      return paper.isOpen ? "Test closed. Learners who already started can finish." : "Test opened";
    });
  };

  const togglePublish = (paper) => {
    const publish = !paper.resultsPublished;
    if (publish && !confirm("Publish the results? Learners will see their marks and the correct answers, and the test will close.")) {
      return;
    }
    act(async () => {
      const payload = { paperIds: [paper._id], publish };
      try {
        await publishResults(id, payload);
      } catch (err) {
        const unmarked = err.response?.data?.details?.unmarked;
        if (!unmarked) throw err;
        if (!confirm(`${errorText(err)}. Publish anyway? Those learners will see "Awaiting marking".`)) {
          return "Not published. The test is closed.";
        }
        await publishResults(id, { ...payload, confirmUnmarked: true });
      }
      return publish ? "Results published" : "Results hidden from learners";
    });
  };

  return (
    <div>
      <Notice notice={notice} />
      {!readOnly && (
        <div className="flex flex-wrap justify-end gap-2 mb-4">
          <Button onClick={() => setEditing({ type: "mcq" })}>
            <Plus size={16} /> MCQ test
          </Button>
          <Button variant="accent" onClick={() => setEditing({ type: "written" })}>
            <Plus size={16} /> Written test
          </Button>
        </div>
      )}

      {!papers.length ? (
        <EmptyState
          icon={ClipboardList}
          title="No tests yet"
          subtitle="Create an MCQ test (marked automatically) or a written test (marked by you)."
        />
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {papers.map((paper) => (
            <Card key={paper._id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-gray-800">{paper.title}</h3>
                  <p className="text-xs text-gray-400 mt-1">
                    {paper.questions.length} questions · {paper.totalMarks} marks · {paper.durationMinutes} min
                  </p>
                </div>
                <Badge variant={paper.type === "mcq" ? "primary" : "accent"}>
                  {paper.type === "mcq" ? "MCQ" : "Written"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2 my-4">
                <Badge variant={paper.isOpen ? "success" : "default"}>{paper.isOpen ? "Open" : "Closed"}</Badge>
                {paper.resultsPublished && <Badge variant="primary">Results published</Badge>}
                <Badge>{paper.attempts.total} attempts</Badge>
                {paper.attempts.inProgress > 0 && <Badge variant="warning">{paper.attempts.inProgress} in progress</Badge>}
                {paper.attempts.toMark > 0 && <Badge variant="danger">{paper.attempts.toMark} to mark</Badge>}
              </div>
              {!readOnly && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant={paper.isOpen ? "outline" : "success"} disabled={busy} onClick={() => toggleOpen(paper)}>
                    {paper.isOpen ? <Lock size={14} /> : <Unlock size={14} />}
                    {paper.isOpen ? "Close test" : "Open test"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy || !paper.attempts.total} onClick={() => togglePublish(paper)}>
                    {paper.resultsPublished ? "Hide results" : "Publish results"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(paper)}>
                    <Pencil size={14} /> Edit
                  </Button>
                  {!paper.attempts.total && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-500"
                      onClick={() => {
                        if (!confirm(`Delete "${paper.title}"?`)) return;
                        act(async () => {
                          await deletePaper(id, paper._id);
                          return "Test deleted";
                        });
                      }}
                    >
                      <Trash2 size={14} /> Delete
                    </Button>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
