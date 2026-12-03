import yaml

class Metric:
    def __init__(self, id: str, domain: str, description: str, table: str, measure: str, synonyms: list[str]):
        self.id = id
        self.domain = domain
        self.description = description
        self.table = table
        self.measure = measure
        self.synonyms = synonyms
    


def load_metric_definition(file_path: str) -> Metric:
    with open(file_path, 'r') as file:
        data = yaml.safe_load(file)
        if measure := data.get('measure') is None:
            raise ValueError(f"Missing 'measure' field in {file_path}")
        return Metric(
            id=data['id'],
            domain=data.get('domain', ''),
            description=data['description'],
            table=data.get('table', ''),
            measure=data.get('measure', ''),
            synonyms=data.get('synonyms', [])
        )

if __name__ == "__main__":
    metric = load_metric_definition('semantic/finance/net_revenue.yaml')
    print(f"Metric ID: {metric.id}")
    print(f"Domain: {metric.domain}")
    print(f"Description: {metric.description}")
    print(f"Table: {metric.table}")
    print(f"Measure: {metric.measure}")
    print(f"Synonyms: {metric.synonyms}")