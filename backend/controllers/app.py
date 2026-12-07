from fastapi import FastAPI
from typing import Any, Annotated
from pydantic import BaseModel


app = FastAPI()

@app.get("/")
async def get_paintings():
    return {"message" : "Welcome on the homepage"}

@app.post("/")
async def like_paintings():
    pass

@app.get("/")
async def recommend_paintings():
    pass



