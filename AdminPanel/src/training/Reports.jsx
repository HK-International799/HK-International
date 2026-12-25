import { useState } from "react";
import { Field, statuses } from "./common";
import api from "../services/api";
export default function Reports({ p, run, student }) {
  const [params, set] = useState({ kind: student ? "Learner" : "Daily" }),
    [list, show] = useState();
  const f = (key, label, options, type) => (
    <Field
      {...{ label, type, options }}
      value={params[key]}
      onChange={(v) => {
        show(null);
        set({ ...params, [key]: v });
      }}
    />
  );
  const fetchReport = (format, signatures = false) =>
    run(async () => {
      const r = await api.get("/training/" + p.batch + "/report", {
        params: { ...params, format, signatures },
        responseType: format === "json" ? "json" : "blob",
      });
      if (format === "json") return show(r.data);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(r.data);
      a.download = "Attendance-" + params.kind + "." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  return (
    <section>
      {!student && (
        <div className="fields">
          {f("kind", "Report", [
            "Daily",
            "Weekly",
            "Consolidated",
            "Learner",
            "Tutor",
            "Monthly",
            "Client",
            "Hours",
            "Blank",
            ...(p.settings ? ["Audit"] : []),
          ])}
          {f("from", "From", null, "date")}
          {f("to", "Through", null, "date")}
          {f("module", "Module")}
          {f("client", "Client")}
          {f("user", "Learner or tutor", [
            ["", "All"],
            ...p.roster.map((x) => [x.id, x.name]),
          ])}
          {f("status", "Status", ["", ...statuses])}
        </div>
      )}
      <div className="line">
        <button className="primary" onClick={() => fetchReport("json")}>
          Generate Attendance Report
        </button>
        {p.settings && !["Audit", "Blank"].includes(params.kind) && (
          <button
            onClick={() => {
              if (
                confirm(
                  "Include private handwritten signatures in a confidential PDF? Store this download securely.",
                )
              )
                fetchReport("pdf", true);
            }}
          >
            PDF with handwritten signatures
          </button>
        )}
        {(student || p.allow.includes("export")) &&
          ["pdf", "xlsx"].map((x) => (
            <button key={x} onClick={() => fetchReport(x)}>
              {x === "pdf" ? "PDF" : "Excel"}
            </button>
          ))}
      </div>
      {list && (
        <>
          <p>
            {list.reference} · {list.generated}
          </p>
          {!list.groups.length && <p>No matching attendance days</p>}
          {list.groups.map((g) => (
            <article key={g.key}>
              <h3>{g.key}</h3>
              <p>{g.summary}</p>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {list.columns.map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((x, k) => (
                          <td key={k}>{x}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
