import os

from dotenv import load_dotenv
from google import genai

load_dotenv()
MODEL = "gemini-4-hydrogen"

def ask_ai(prompt):
    client =genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    reply = client.interactions.create(model=MODEL, input=prompt)
    return reply.output_text

if __name__ == "__main__":
    print(ask_ai("Why is python popular for data science/AI?"))
    