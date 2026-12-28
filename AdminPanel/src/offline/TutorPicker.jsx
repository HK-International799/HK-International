import { useCallback } from "react";
import { listTutors } from "./offlineService";
import { useLoad } from "./shared";

export default function TutorPicker({ value, onChange }) {
  const load = useCallback(() => listTutors(), []);
  const { data: tutors, error } = useLoad(load);

  return (
    <div>
      <p className="text-sm font-medium text-gray-600 mb-1">Tutors</p>
      {error && <p className="text-xs text-red-500">{error}</p>}
      {tutors && !tutors.length && (
        <p className="text-xs text-gray-400">
          No tutors yet. Add one on the Learners page with the role Tutor.
        </p>
      )}
      <div className="max-h-44 overflow-y-auto space-y-1">
        {(tutors || []).map((tutor) => (
          <label key={tutor._id} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-50 text-sm">
            <input
              type="checkbox"
              className="w-4 h-4 accent-indigo-600"
              checked={value.includes(tutor._id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, tutor._id] : value.filter((id) => id !== tutor._id))
              }
            />
            <span className="font-medium text-gray-700">{tutor.name}</span>
            <span className="text-xs text-gray-400">{tutor.email}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
