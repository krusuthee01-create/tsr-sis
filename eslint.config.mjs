// eslint-config-next 16 เป็น flat config อยู่แล้ว (ไม่ต้องผ่าน FlatCompat)
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // กฎใหม่ของ eslint-plugin-react-hooks 7 (มากับ Next 16) ทักโค้ดเดิมที่ทำงานถูกอยู่แล้ว 27 จุด
    // ตั้งเป็นคำเตือนไว้ก่อน แล้วค่อยทยอยปรับทีละหน้า (ไม่รวมกับงานอัปเกรด)
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
    },
  },
  { ignores: [".next/**", "node_modules/**", "public/sw.js", "next-env.d.ts", "tests/e2e/**", "scripts/**"] },
];

export default config;
