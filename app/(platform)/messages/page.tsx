// The right half of Messages before anyone is picked (layout.tsx has the list).
import { MessageSquareIcon } from "@/app/components/icons";

export default function NobodyPicked() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-[#f7f6f1] p-8 text-center text-sm text-[#6b705c]">
      <MessageSquareIcon size={28} className="text-[#c9c3b1]" />
      Pick someone from the list.
    </div>
  );
}
