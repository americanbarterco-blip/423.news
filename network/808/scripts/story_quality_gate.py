"""808 story-body quality gate. No dependencies; used by tests and future Claudia integration."""
import re

MIN_BODY_WORDS = 121

def count_story_body_words(body):
    text = str(body or "")
    text = re.sub(r"(?ims)^###\s+Sources\s*$[\s\S]*$", " ", text)
    text = re.sub(r"(?im)^>\s*\*\*Editorial status:.*$", " ", text)
    text = re.sub(r"<!--[\s\S]*?-->", " ", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"!\[[^]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"\[([^]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", " ", text)
    return len(re.findall(r"\b[\w’'-]+\b", text, flags=re.UNICODE))

def validate_story_body(body):
    words = count_story_body_words(body)
    return {"valid": words >= MIN_BODY_WORDS, "word_count": words, "minimum": MIN_BODY_WORDS}
