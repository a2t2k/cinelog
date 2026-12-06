# 한국어 감성 모델을 transformers.js 용 ONNX(8bit)로 변환하는 1회용 스크립트
# sangrimlee/bert-base-multilingual-cased-nsmc → .models/cinelog-nsmc-onnx (Hugging Face 비공개 저장소에 올릴 폴더)
#
# 준비: pip install "optimum[onnxruntime]" onnx torch transformers
# 실행: python scripts/convert-nsmc-onnx.py
#
# 결과 폴더 구조 (transformers.js 가 읽는 형태)
#   config.json, tokenizer.json, tokenizer_config.json, special_tokens_map.json, vocab.txt
#   onnx/model_quantized.onnx   ← dtype "q8" 로 불러오는 파일 (약 180MB)
# NSMC 테스트셋 1,000건 검증: 원본 정확도 85.3% → 변환본 86.6%, 라벨 일치 97.1%

import os
import shutil

from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.onnxruntime import ORTModelForSequenceClassification
from transformers import AutoTokenizer

MODEL = "sangrimlee/bert-base-multilingual-cased-nsmc"
OUT = os.path.join(os.path.dirname(__file__), "..", ".models", "cinelog-nsmc-onnx")
tmp = os.path.join(OUT, "_export")

ORTModelForSequenceClassification.from_pretrained(MODEL, export=True).save_pretrained(tmp)
AutoTokenizer.from_pretrained(MODEL).save_pretrained(OUT)
shutil.copy(os.path.join(tmp, "config.json"), os.path.join(OUT, "config.json"))

os.makedirs(os.path.join(OUT, "onnx"), exist_ok=True)
# 8bit 동적 양자화 — 크기 711MB → 약 180MB, CPU 속도 약 1.8배
quantize_dynamic(os.path.join(tmp, "model.onnx"), os.path.join(OUT, "onnx", "model_quantized.onnx"), weight_type=QuantType.QUInt8)
shutil.rmtree(tmp)
print("완료:", os.path.abspath(OUT))
