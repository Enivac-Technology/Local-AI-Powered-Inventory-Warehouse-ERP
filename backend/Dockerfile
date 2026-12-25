FROM python:3.12-slim

WORKDIR /app

# Install PostgreSQL driver alongside base requirements for Cloud Run / Railway / Render
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt psycopg[binary]

COPY . .

ENV PORT=8080
EXPOSE 8080

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080}"]
