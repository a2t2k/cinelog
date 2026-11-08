import { splitProfanity } from "@/lib/profanity";

// 욕설·비속어 구간만 블러 처리해서 보여주는 텍스트
export default function ProfanityText({ text }: { text: string }) {
  return (
    <>
      {splitProfanity(text).map((part, i) =>
        part.bad ? (
          <span key={i} title="부적절한 표현이 가려졌습니다">
            <span aria-hidden className="inline-block select-none" style={{ filter: "blur(5px)" }}>
              {part.text}
            </span>
            <span className="sr-only">(가려진 표현)</span>
          </span>
        ) : (
          part.text
        )
      )}
    </>
  );
}
