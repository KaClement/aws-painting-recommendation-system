from fastapi import FastAPI
from typing import Any, Annotated
from pydantic import BaseModel


app = FastAPI()

@app.get("/")
async def get_movie(query: str): 
    return query

