// Frontend pipeline: type check + tests → build image (nginx + built files) → push → deploy to Kubernetes.
// Set-up of the server, Jenkins and the cluster: DEPLOY.md in the backend repository (mill-qc-be).
// The backend pipeline must have deployed once first (namespace, Secret, database and the "backend" Service).
//
// Needs on the Jenkins machine: docker (the jenkins user in the "docker" group) and kubectl. Node is NOT needed there.
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 30, unit: 'MINUTES')
    }

    // Checks GitHub for new commits every 5 minutes. With a GitHub webhook set up this can go.
    triggers {
        pollSCM('H/5 * * * *')
    }

    parameters {
        booleanParam(name: 'RUN_TESTS', defaultValue: true, description: 'Type check, test and lint before building')
        booleanParam(name: 'DEPLOY', defaultValue: true, description: 'Deploy to Kubernetes after pushing the image')
    }

    environment {
        REGISTRY   = "${env.REGISTRY ?: 'localhost:5000'}"
        IMAGE_NAME = 'mill-qc-web'
        NAMESPACE  = 'mill-qc'
        KUBE_CREDENTIALS = 'kubeconfig'
    }

    stages {
        stage('Version') {
            steps {
                script {
                    def commit = sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()
                    env.IMAGE = "${env.REGISTRY}/${env.IMAGE_NAME}:${env.BUILD_NUMBER}-${commit}"
                    currentBuild.description = env.IMAGE
                }
                echo "Image: ${env.IMAGE}"
            }
        }

        stage('Check') {
            when { expression { params.RUN_TESTS } }
            steps {
                // Same checks as on a developer machine: types, unit tests (incl. every text in en/te/hi), lint.
                sh '''
                    docker run --rm \
                        -u "$(id -u):$(id -g)" \
                        -e HOME=/tmp -e npm_config_cache=/tmp/.npm -e CI=true \
                        -v "$PWD:/app" -w /app \
                        node:22-slim \
                        sh -c "npm ci --no-audit --no-fund && npx tsc -b && npm test && npm run lint"
                '''
            }
        }

        stage('Build image') {
            steps {
                sh 'docker build --pull -t "$IMAGE" .'
            }
        }

        stage('Push image') {
            steps {
                sh 'docker push "$IMAGE"'
            }
        }

        stage('Deploy') {
            when { expression { params.DEPLOY } }
            steps {
                withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                    sh '''
                        set -e
                        if ! kubectl -n "$NAMESPACE" get service backend >/dev/null 2>&1; then
                            echo "The backend is not deployed yet in namespace $NAMESPACE. Run the backend pipeline first."
                            exit 1
                        fi
                        sed "s#__IMAGE__#${IMAGE}#" k8s/web.yaml | kubectl apply -f -
                        kubectl -n "$NAMESPACE" annotate deployment/web --overwrite \
                            kubernetes.io/change-cause="Jenkins build ${BUILD_NUMBER}: ${IMAGE}"
                        kubectl -n "$NAMESPACE" rollout status deployment/web --timeout=180s
                    '''
                }
            }
            post {
                failure {
                    withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                        sh '''
                            kubectl -n "$NAMESPACE" get pods -l app=web -o wide || true
                            kubectl -n "$NAMESPACE" logs deployment/web --tail=50 || true
                            kubectl -n "$NAMESPACE" rollout undo deployment/web || true
                        '''
                    }
                }
            }
        }
    }

    post {
        success {
            echo "Deployed ${env.IMAGE}"
        }
        always {
            sh 'docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true'
        }
    }
}
