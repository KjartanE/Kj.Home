import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Not found"
};

export default function NotFound() {
  return <p className="px-4 py-5 wide:px-6">nothing at this address. pick a tab.</p>;
}
