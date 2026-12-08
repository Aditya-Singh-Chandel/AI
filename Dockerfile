FROM python:3.12-slim
WORKDIR /srv/dawaghar
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-hin && rm -rf /var/lib/apt/lists/*
COPY requirements.txt requirements-voice.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home app && mkdir /data && chown app:app /data
ARG WITH_WHISPER=0
ARG WHISPER_VARIANT=small
COPY tools/prepare_whisper.py ./tools/
ENV DAWAGHAR_WHISPER_MODEL=/opt/dawaghar-whisper
RUN if [ "$WITH_WHISPER" = "1" ]; then pip install --no-cache-dir -r requirements-voice.txt && python tools/prepare_whisper.py --model "$WHISPER_VARIANT" --directory "$DAWAGHAR_WHISPER_MODEL" && chmod -R a+rX "$DAWAGHAR_WHISPER_MODEL"; fi
COPY references.py citizen.py app.py partners.py messaging.py reviews.py invite_partner.py infrastructure.py presentations.py catalogue.py transliteration.py partner_requests.py district_reports.py ./
COPY data ./data
COPY storage.py postgres_schema.sql migrate_storage.py sample_pharmacies.py ./
COPY patient_records.py rx_lines.py medicine_knowledge.py knowledge_vectors.py ./
COPY citizen_workflow.py speech_input.py public_catalogue.py review_objects.py pickup_trips.py trip_distances.py ./
COPY samples ./samples
COPY web ./web
USER app
ENV DAWAGHAR_DB=/data/pilot.sqlite3
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
