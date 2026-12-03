from typing import Any
from pydantic import BaseModel
from datetime import datetime
import pymysql


data_source = "../data/"
connection = pymysql.connect(
    host='localhost',
    user= 'user',
    password= 'password',
    database= 'nimbus'
)
print('connection:', connection)





