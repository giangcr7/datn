"use client";

import { useEffect, useState } from "react";
import { Alert, Card, Space, Spin, Switch, Table, Tag, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { DiffOutlined } from "@ant-design/icons";

const { Text } = Typography;

type DiffRow = {
  field: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
};

type DiffResponse = {
  diplomaId: string;
  mode: "REPLACEMENT" | "VERSION" | "NONE";
  leftTitle: string;
  rightTitle: string;
  changedCount: number;
  rows: DiffRow[];
};

export default function DiplomaDiffPanel({ diplomaId }: { diplomaId: string }) {
  const [data, setData] = useState<DiffResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/integrity/diplomas/${encodeURIComponent(diplomaId)}/diff`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload) setData(payload);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [diplomaId]);

  if (loading) {
    return (
      <div className="my-3 text-center">
        <Spin size="small" />
      </div>
    );
  }
  if (!data || data.mode === "NONE" || data.rows.length === 0) return null;

  const visibleRows = onlyChanged
    ? data.rows.filter((r) => r.changed)
    : data.rows;

  const columns: TableColumnsType<DiffRow> = [
    {
      title: "Trường thông tin",
      dataIndex: "label",
      width: 170,
      render: (val: string, row) => (
        <Space size={6} wrap>
          <Text strong={row.changed}>{val}</Text>
          {row.changed && <Tag color="orange">Đã đổi</Tag>}
        </Space>
      ),
    },
    {
      title: data.leftTitle || "Trước thay đổi",
      dataIndex: "before",
      render: (val: string, row) => (
        <span
          className={
            row.changed
              ? "bg-red-50 text-red-700 px-1.5 py-0.5 rounded break-all text-xs line-through"
              : "text-xs text-slate-600 break-all"
          }
        >
          {val}
        </span>
      ),
    },
    {
      title: data.rightTitle || "Sau thay đổi",
      dataIndex: "after",
      render: (val: string, row) => (
        <span
          className={
            row.changed
              ? "bg-green-50 text-green-700 font-semibold px-1.5 py-0.5 rounded break-all text-xs"
              : "text-xs text-slate-600 break-all"
          }
        >
          {val}
        </span>
      ),
    },
  ];

  return (
    <Card
      size="small"
      className="mt-4"
      title={
        <Space wrap size={6}>
          <DiffOutlined style={{ color: "#d46b08" }} />
          <span>
            So sánh đối chiếu (
            {data.mode === "REPLACEMENT"
              ? "Bản gốc ↔ Bản thay thế"
              : "Phiên bản trước ↔ Mới nhất"}
            )
          </span>
          <Tag color="volcano">{data.changedCount} trường thay đổi</Tag>
        </Space>
      }
      extra={
        <Space size={6}>
          <Switch
            size="small"
            checked={onlyChanged}
            onChange={setOnlyChanged}
          />
          <Text type="secondary" className="text-xs">
            Chỉ xem trường đổi
          </Text>
        </Space>
      }
    >
      {visibleRows.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="Không có sự khác biệt ở các trường dữ liệu chính."
        />
      ) : (
        <Table<DiffRow>
          rowKey="field"
          size="small"
          columns={columns}
          dataSource={visibleRows}
          pagination={false}
          scroll={{ x: 560 }}
        />
      )}
    </Card>
  );
}
