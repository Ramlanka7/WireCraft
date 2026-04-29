import { useState } from "react";
import type { Collection } from "../../shared/contracts/ipc";

interface SaveDialogProps {
  initialName: string;
  collections: Collection[];
  initialCollectionId: string | null;
  onSave: (name: string, collectionId: string | null) => void;
  onClose: () => void;
}

export const SaveDialog = ({
  initialName,
  collections,
  initialCollectionId,
  onSave,
  onClose,
}: SaveDialogProps) => {
  const [name, setName] = useState(initialName);
  const [collectionId, setCollectionId] = useState<string | null>(initialCollectionId);

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Save Request</h3>
        <label className="dialog-field">
          <span>Name</span>
          <input
            className="inline-input"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && name.trim() && onSave(name.trim(), collectionId)
            }
          />
        </label>
        <label className="dialog-field">
          <span>Collection</span>
          <select
            className="method-select"
            style={{ width: "100%" }}
            value={collectionId ?? ""}
            onChange={(e) => setCollectionId(e.target.value || null)}
          >
            <option value="">— None —</option>
            {collections.map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collection.name}
              </option>
            ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button className="ghost-button" type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-button"
            type="button"
            disabled={!name.trim()}
            onClick={() => onSave(name.trim(), collectionId)}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};