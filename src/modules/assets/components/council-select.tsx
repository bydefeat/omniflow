"use client";

import { Select } from "antd";

type Person = { id: string; name: string; title: string; departmentName: string };

export function CouncilSelect({ people, value, onChange }: { people: Person[]; value?: string[]; onChange?: (value: string[]) => void }) {
  return (
    <Select
      mode="multiple"
      value={value}
      onChange={onChange}
      showSearch={{ optionFilterProp: "label" }}
      placeholder="Chọn theo thứ tự ký: người đầu tiên là trưởng ban"
      options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.title} · ${p.departmentName}` }))}
    />
  );
}
