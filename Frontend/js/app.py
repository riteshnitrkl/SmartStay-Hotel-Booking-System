from flask import send_from_directory

@app.route('/')
def serve_index():
    return send_from_directory('Frontend', 'index.html')

@app.route('/<path:filename>')
def serve_static(filename):
    return send_from_directory('Frontend', filename)
