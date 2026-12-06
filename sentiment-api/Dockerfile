# CINELOG 감성 분석 서버 — Hugging Face Spaces(Docker) 배포용
# Spaces 는 1000번 사용자로 실행하고 7860 포트를 열어야 함

FROM python:3.12-slim

RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    HF_HOME=/home/user/.cache/huggingface \
    SENTIMENT_DEVICE=cpu \
    PYTHONUNBUFFERED=1
WORKDIR /home/user/app

# CPU 전용 PyTorch 를 먼저 설치 (GPU 버전보다 훨씬 가벼움) → 나머지 패키지
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir --user -r requirements.txt

# 모델을 이미지에 미리 받아둠 → 서버가 깨어날 때마다 다운로드하지 않아 시작이 빨라짐
RUN python -c "from transformers import pipeline; \
pipeline('text-classification', model='sangrimlee/bert-base-multilingual-cased-nsmc'); \
pipeline('text-classification', model='cardiffnlp/twitter-roberta-base-sentiment-latest')"

COPY --chown=user main.py .

EXPOSE 7860
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
