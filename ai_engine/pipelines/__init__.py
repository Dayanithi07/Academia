# AI/ML Pipelines package:
# - pdf_extractor.py (PyMuPDF + Tesseract/PaddleOCR)
# - question_splitter.py (Regex + Gemini API fallback)
# - document_processing/extractor.py (PyMuPDF digital text + OCR fallback)
# - question_extraction/splitter.py (Regex + google-genai LLM fallback + confidence)
# - classifier.py (Logistic Regression syllabus classifier + confidence)
# - embedder.py (Sentence Transformers + pgvector semantic duplicate flagging)
# - recommendations/recommender.py (Cold-start syllabus + warm-start weak-topic explainer)
